#!/usr/bin/env python3
"""Каждые 10 минут снимает число скачиваний релизов и копит историю в data/history.json (или .enc).

Что отслеживать, задаётся в repos.txt (или repos.enc, если включён пароль):
    [Название списка]        начало списка (до первого заголовка список «Мои репозитории»)
    user: логин              все репозитории пользователя (кроме форков) с файлами в релизах
    owner/repo               отдельный репозиторий
    skip: owner/repo         не отслеживать
Строки с # игнорируются.
"""
import base64
import calendar
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor

API = os.environ.get("GH_API", "https://api.github.com")
DEFAULT_LIST = "Мои репозитории"
KEEP_FINE = 7 * 86400         # все замеры хранятся 7 суток, дальше по одному в час
KEEP_HOURLY = 120 * 86400     # почасовые точки хранятся 120 суток, дальше по одной в сутки
FILE_GAP = 20 * 3600          # данные по файлам снимаем не чаще раза в ~сутки
FILE_MAX = 1000               # максимум снимков по файлам на репозиторий
FH_KEEP = 14 * 86400         # сколько хранить почасовые скачивания по файлам
GONE_KEEP = 7 * 86400         # сколько помнить счётчики пропавших файлов (на случай сбоя GitHub)
ITER = 200000
PLAIN = os.path.join("data", "history.json")
ENC = os.path.join("data", "history.enc")
REPO_RE = re.compile(r"^[\w.-]+/[\w.-]+$")
USER_RE = re.compile(r"^[\w.-]+$")
PLACEHOLDER = ("# Список репозиториев зашифрован и хранится в файле repos.enc.\n"
               "# Менять его удобнее на сайте: вкладка «Репозитории».\n")


# ---------- шифрование ----------
def _key(password, salt, it):
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, it, 32)


def encrypt_text(text, password):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    raw = text.encode("utf-8")
    z = 0
    if len(raw) > 256:
        raw, z = zlib.compress(raw, 9), 1
    salt, nonce = os.urandom(16), os.urandom(12)
    ct = AESGCM(_key(password, salt, ITER)).encrypt(nonce, raw, None)
    b = lambda x: base64.b64encode(x).decode()
    return json.dumps({"v": 1, "i": ITER, "s": b(salt), "n": b(nonce), "z": z, "c": b(ct)})


def decrypt_text(blob, password):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    e = json.loads(blob)
    d = base64.b64decode
    raw = AESGCM(_key(password, d(e["s"]), e["i"])).decrypt(d(e["n"]), d(e["c"]), None)
    if e.get("z"):
        raw = zlib.decompress(raw)
    return raw.decode("utf-8")


def decrypt_any(blob, password):
    """Пробует текущий пароль, затем STATS_PASSWORD_OLD (для смены пароля)."""
    try:
        return decrypt_text(blob, password), False
    except Exception:
        oldpw = os.environ.get("STATS_PASSWORD_OLD", "").strip()
        if oldpw:
            return decrypt_text(blob, oldpw), True
        raise


# ---------- конфиг ----------
def norm_repo(tok):
    t = re.sub(r"^(https?://)?(www\.)?github\.com/", "", tok.strip().rstrip("/"), flags=re.I)
    parts = t.split("/")
    if len(parts) < 2:
        return None
    name = parts[1][:-4] if parts[1].endswith(".git") else parts[1]
    repo = f"{parts[0]}/{name}"
    return repo if REPO_RE.match(repo) else None


def parse_config(text):
    """-> {имя списка: {"users":[], "repos":[], "skip":set()}} (порядок сохраняется)"""
    lists, cur = {}, None

    def get(name):
        if name not in lists:
            lists[name] = {"users": [], "repos": [], "skip": set()}
        return lists[name]

    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        m = re.match(r"^\[(.+)\]$", line)
        if m:
            cur = get(m.group(1).strip())
            continue
        if cur is None:
            cur = get(DEFAULT_LIST)
        m = re.match(r"^(users?|skip)\s*:\s*(.*)$", line, re.I)
        if m:
            kind = m.group(1).lower()
            for tok in re.split(r"[\s,;]+", m.group(2)):
                if not tok:
                    continue
                if kind == "skip":
                    r = norm_repo(tok)
                    if r:
                        cur["skip"].add(r.lower())
                else:
                    u = re.sub(r"^(https?://)?(www\.)?github\.com/", "", tok, flags=re.I).strip("/")
                    if USER_RE.match(u) and u.lower() not in {x.lower() for x in cur["users"]}:
                        cur["users"].append(u)
            continue
        for tok in re.split(r"[\s,;]+", line):
            r = norm_repo(tok)
            if r and r.lower() not in {x.lower() for x in cur["repos"]}:
                cur["repos"].append(r)
    return lists


def has_active_lines(text):
    return any(l.split("#", 1)[0].strip() for l in text.splitlines())


# ---------- GitHub ----------
def request(url, token):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "gh-downloads-collector"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = json.load(resp)
        link = resp.headers.get("Link", "")
    nxt = None
    for part in link.split(","):
        if 'rel="next"' in part:
            nxt = part[part.find("<") + 1:part.find(">")]
    return body, nxt


def fetch_all(url, token):
    items = []
    while url:
        body, url = request(url, token)
        items.extend(body)
    return items


def iso_ts(s):
    try:
        return calendar.timegm(time.strptime(s, "%Y-%m-%dT%H:%M:%SZ"))
    except Exception:
        return None


def fetch_repo(repo, token):
    """-> (total, cur{tag:{asset:count}}, rl{tag:{t,n}}, assets[(tag, имя, id, count)], au{tag:{asset:[создан, обновлён]}})"""
    total, cur, rl, aid, au = 0, {}, {}, [], {}
    for rel in fetch_all(f"{API}/repos/{repo}/releases?per_page=100", token):
        tag = rel.get("tag_name") or str(rel.get("id"))
        rl[tag] = {"t": iso_ts(rel.get("published_at") or rel.get("created_at") or ""),
                   "n": rel.get("name") or tag}
        for a in rel.get("assets", []):
            total += a["download_count"]
            cur.setdefault(tag, {})[a["name"]] = a["download_count"]
            aid.append((tag, a["name"], str(a.get("id") or f"{tag}/{a['name']}"), a["download_count"]))
            au.setdefault(tag, {})[a["name"]] = [iso_ts(a.get("created_at") or ""), iso_ts(a.get("updated_at") or "")]
    return total, cur, rl, aid, au


def discover(user, token):
    items = fetch_all(f"{API}/users/{user}/repos?per_page=100&type=owner", token)
    return [r["full_name"] for r in items if not r.get("fork")]


# ---------- история ----------
def thin(snaps, now):
    """Свежие (до 7 суток) — все замеры; до 120 суток — по одному (последнему) в час; старше — по одному в сутки."""
    out = []
    for s in snaps:
        age = now - s[0]
        if age <= KEEP_FINE:
            out.append(s)
            continue
        step = 3600 if age <= KEEP_HOURLY else 86400
        if out and out[-1][0] // step == s[0] // step and now - out[-1][0] > KEEP_FINE:
            out[-1] = s
        else:
            out.append(s)
    return out


def advance(rec, total, cur, assets, now):
    """Главный подсчёт. Возвращает (накопительная сумма репозитория, накопительные числа по файлам).

    GitHub отдаёт только текущий счётчик каждого файла. Мы помним счётчик каждого файла по его id
    и прибавляем только прирост. Заменённый файл получает новый id и считается с нуля, а всё, что
    уже набрано, остаётся. Счётчики пропавших файлов помним ещё неделю: если GitHub на минуту
    «потерял» файл и вернул его, мы не посчитаем его скачивания второй раз."""
    s = rec["s"]
    base = rec.get("tot", s[-1][1] if s else None)
    prev = rec.get("aid")
    cc = rec.get("cc")
    if cc is None:
        cc = {t: dict(a) for t, a in (rec.get("cur") or {}).items()}
    if base is None:                       # самый первый замер: берём как есть
        tot = total
        cc = {t: dict(a) for t, a in cur.items()}
    elif prev is None:                     # история старого формата: один раз считаем по именам файлов
        tot = base + max(0, total - rec.get("rt", base))
        raw_prev = rec.get("raw")
        if raw_prev is None:
            raw_prev = rec.get("cur") or {}
        for tag, name, _, cnt in assets:
            cc.setdefault(tag, {})[name] = bump(raw_prev.get(tag, {}).get(name), cnt, cc.get(tag, {}).get(name))
    else:
        tot = base
        fh = rec.setdefault("fh", {})
        hk = str(now // 3600 * 3600)
        for tag, name, i, cnt in assets:
            p = prev.get(i)
            d = cnt if p is None else max(0, cnt - p)
            tot += d
            cc.setdefault(tag, {})[name] = cc.get(tag, {}).get(name, 0) + d
            if d > 0:                      # почасовые скачивания по каждому файлу (по времени замера)
                b = fh.setdefault(hk, {}).setdefault(tag, {})
                b[name] = b.get(name, 0) + d
        for k in [k for k in fh if int(k) < now - FH_KEEP]:
            del fh[k]
    present = {i: cnt for _, _, i, cnt in assets}
    mem, gone = dict(prev or {}), rec.get("ag") or {}
    for i in list(mem):
        if i in present:
            gone.pop(i, None)
        elif now - gone.setdefault(i, now) > GONE_KEEP:
            del mem[i]
            del gone[i]
    mem.update(present)
    rec["aid"], rec["ag"], rec["tot"], rec["rt"], rec["cc"], rec["raw"] = mem, gone, tot, total, cc, cur
    return tot, {t: {n: cc[t][n] for n in a} for t, a in cur.items()}


def bump(prev, cnt, base):
    """Накопительное значение файла: рост счётчика прибавляем; если счётчик упал (файл заменили), считаем с нуля, но уже набранное не теряем."""
    if base is None:
        return cnt
    if prev is not None and cnt >= prev:
        return base + cnt - prev
    return base + cnt


def repair(rec):
    """Один раз чинит историю, где замена файла обнулила счётчик: ряд становится накопительным."""
    s = rec.get("s") or []
    acc, fixed = None, []
    for ts, v in s:
        if acc is None:
            acc, prev = v, v
        else:
            acc += v - prev if v >= prev else 0
            prev = v
        fixed.append([ts, acc])
    rec["s"] = fixed
    cur = rec.get("cur") or {}
    cc = {}
    for tag, names in (rec.get("f") or {}).items():
        for name, e in names.items():
            a = prev = None
            for i, v in enumerate(e["c"]):
                if v is None:
                    continue
                if a is None:
                    a = v
                else:
                    a += v - prev if v >= prev else 0
                prev = v
                e["c"][i] = a
                last_raw = v
            if a is not None:
                raw = cur.get(tag, {}).get(name)
                if raw is not None:
                    a = a + (raw - last_raw if raw >= last_raw else raw)
                cc.setdefault(tag, {})[name] = a
    for tag, names in cur.items():
        for name, raw in names.items():
            cc.setdefault(tag, {}).setdefault(name, raw)
    rec["raw"] = cur
    rec["rt"] = sum(c for names in cur.values() for c in names.values())
    rec["cc"] = cc
    rec["cur"] = {t: {n: cc[t][n] for n in names} for t, names in cur.items()}


def update_files(rec, cur, rl, now):
    rec["rl"] = rl
    rec["cur"] = cur
    rec["ct"] = now
    pt = rec.setdefault("pt", [])
    f = rec.setdefault("f", {})
    if pt and now - pt[-1] < FILE_GAP:
        return
    pt.append(now)
    n = len(pt) - 1
    for tag, assets in cur.items():
        for name, cnt in assets.items():
            e = f.setdefault(tag, {}).setdefault(name, {"o": n, "c": []})
            e["c"].extend([None] * (n - e["o"] - len(e["c"])))
            e["c"].append(cnt)
    if len(pt) > FILE_MAX:
        k = len(pt) - FILE_MAX
        del pt[:k]
        for tag in list(f):
            for name in list(f[tag]):
                e = f[tag][name]
                e["o"] -= k
                if e["o"] < 0:
                    e["c"] = e["c"][-e["o"]:]
                    e["o"] = 0
                if not e["c"]:
                    del f[tag][name]
            if not f[tag]:
                del f[tag]


def migrate(old):
    """v1 ({"repos": {name: [[ts,total]]}}) -> v2"""
    if old.get("v") == 2:
        return old
    repos = {k: {"s": v} for k, v in old.get("repos", {}).items() if isinstance(v, list)}
    return {"v": 2, "updated": old.get("updated", 0), "lists": {}, "repos": repos, "archive": {}}


def main():
    password = os.environ.get("STATS_PASSWORD", "").strip()
    os.makedirs("data", exist_ok=True)

    # --- конфиг ---
    text = ""
    if os.path.exists("repos.txt"):
        with open("repos.txt", encoding="utf-8") as f:
            text = f.read()
    if password:
        if has_active_lines(text):
            with open("repos.enc", "w", encoding="utf-8") as f:
                f.write(encrypt_text(text, password))
            with open("repos.txt", "w", encoding="utf-8") as f:
                f.write(PLACEHOLDER)
        elif os.path.exists("repos.enc"):
            try:
                with open("repos.enc", encoding="utf-8") as f:
                    text, used_old = decrypt_any(f.read(), password)
                if used_old:      # смена пароля: перешифровываем список
                    with open("repos.enc", "w", encoding="utf-8") as f:
                        f.write(encrypt_text(text, password))
            except Exception:
                sys.exit("Не удалось расшифровать repos.enc: пароль в секрете STATS_PASSWORD не подходит")
    cfg = parse_config(text)
    if not any(l["users"] or l["repos"] for l in cfg.values()):
        sys.exit("Список пуст: впишите в repos.txt строку «user: ваш_логин» или owner/repo")

    # --- старая история ---
    old = {}
    try:
        if os.path.exists(ENC) and password:
            with open(ENC, encoding="utf-8") as f:
                old = json.loads(decrypt_any(f.read(), password)[0])
        elif os.path.exists(ENC):
            sys.exit("Найден data/history.enc, но секрет STATS_PASSWORD не задан")
        elif os.path.exists(PLAIN):
            with open(PLAIN, encoding="utf-8") as f:
                old = json.load(f)
    except SystemExit:
        raise
    except Exception as e:
        sys.exit(f"Не удалось прочитать историю (неверный пароль?): {e}")
    old = migrate(old) if old else {"v": 2, "lists": {}, "repos": {}, "archive": {}}
    old.setdefault("archive", {})
    if not old.get("fix"):                     # одноразово: исправить обнулённые заменой файлов ряды
        for r in list(old["repos"].values()) + list(old["archive"].values()):
            repair(r)
    old_low = {k.lower(): k for k in old["repos"]}

    token = os.environ.get("GITHUB_TOKEN")
    now = int(time.time())

    # --- цели по спискам ---
    lists, targets = {}, {}   # targets: lower -> (repo, обязательный)
    for lname, c in cfg.items():
        members = []

        def add(r, required):
            if r.lower() in c["skip"] or any(r.lower() == m.lower() for m in members):
                return
            members.append(r)
            if r.lower() not in targets or required:
                targets[r.lower()] = (r, required)

        for r in c["repos"]:
            add(r, True)
        for u in c["users"]:
            try:
                found = discover(u, token)
            except Exception as e:
                print(f"WARN не удалось получить репозитории {u}: {e}", file=sys.stderr)
                found = [k for k in old["repos"] if k.split("/")[0].lower() == u.lower()]
            for r in found:
                add(r, False)
        lists[lname] = members

    def job(item):
        repo, _ = item
        try:
            return repo, fetch_repo(repo, token), None
        except urllib.error.HTTPError as e:
            if e.code in (403, 429) and (e.headers.get("X-RateLimit-Remaining") == "0" or e.headers.get("Retry-After")):
                return repo, None, {"c": "limit", "m": "лимит запросов GitHub"}
            return repo, None, {"c": e.code, "m": str(e)}
        except Exception as e:
            return repo, None, {"c": "net", "m": str(e)}

    with ThreadPoolExecutor(max_workers=6) as ex:
        results = list(ex.map(job, targets.values()))

    repos, ok, errors = {}, 0, 0
    errs, errs_old = {}, old.get("errors", {})
    archive = old["archive"]
    arch_low = {k.lower(): k for k in archive}
    for repo, data, err in results:
        required = targets[repo.lower()][1]
        key = old_low.get(repo.lower())
        rec = old["repos"].get(key) if key else None
        if rec is None and repo.lower() in arch_low:      # вернули репозиторий: достаём из архива
            rec = archive.pop(arch_low[repo.lower()])
        rec = rec or {"s": []}
        if err:
            errors += 1
            print(f"WARN {repo}: {err['m']}", file=sys.stderr)
            if err["c"] != "limit":
                prev = errs_old.get(repo) or errs_old.get(old_low.get(repo.lower(), ""), {})
                errs[repo] = {"c": err["c"], "t": prev.get("t", now), "l": now, "n": prev.get("n", 0) + 1}
            elif repo in errs_old:
                errs[repo] = errs_old[repo]
        else:
            ok += 1
            total, cur, rl, aid, au = data
            if not cur and rec["s"] and (rec.get("aid") or errs_old.get(repo, {}).get("c") == "empty"):
                # в релизах сейчас нет файлов (например, файл как раз заменяют): состояние не трогаем,
                # чтобы после возвращения файлов не посчитать их заново; ошибку показываем, только если так 3 замера подряд
                po = errs_old.get(repo, {})
                n = po.get("n", 0) + 1 if po.get("c") == "empty" else 1
                errs[repo] = {"c": "empty", "t": po.get("t", now) if po.get("c") == "empty" else now, "l": now, "n": n}
                rec["s"].append([now, rec.get("tot", rec["s"][-1][1])])
            elif cur or required or rec["s"]:
                tot, cum = advance(rec, total, cur, aid, now)
                rec["s"].append([now, tot])
                rec["au"] = au
                update_files(rec, cum, rl, now)
        rec["s"] = thin(rec["s"], now)
        if rec["s"]:
            repos[repo] = rec
    # убранные из списков -> архив
    for k, rec in old["repos"].items():
        if k.lower() not in {r.lower() for r in repos}:
            archive[k] = rec
    for k in list(archive):
        if k.lower() in {r.lower() for r in repos}:
            del archive[k]
    for lname in lists:
        lists[lname] = [r for r in lists[lname] if r in repos]

    errs = {k: v for k, v in errs.items() if k.lower() in {r.lower() for r in targets}}
    out = {"v": 2, "updated": now, "lists": lists, "repos": repos, "archive": archive, "errors": errs, "fix": 1}
    blob = json.dumps(out, separators=(",", ":"), ensure_ascii=False)
    if password:
        with open(ENC, "w", encoding="utf-8") as f:
            f.write(encrypt_text(blob, password))
        if os.path.exists(PLAIN):
            os.remove(PLAIN)
    else:
        with open(PLAIN, "w", encoding="utf-8") as f:
            f.write(blob)
    print(f"OK: обновлено {ok}, ошибок {errors}, репозиториев {len(repos)}, списков {len(lists)}")
    if ok == 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
