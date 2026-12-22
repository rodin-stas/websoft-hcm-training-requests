#!/usr/bin/env python3
"""Первичная настройка стенда: пустой MSSQL -> HCM с данными в WTDB.

Запуск: python3 docker/init.py (один раз, на пустых томах).
Команды HCM доступны только в консоли сервера, поэтому скрипт
подключается к ней через docker attach и отвечает на вопросы Y/N.
"""
import os, pty, re, select, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
HCM = "sm-hcm-hcm-1"


def compose(*args, storage=None, stdin=None):
    env = dict(os.environ)
    if storage:
        env["HCM_STORAGE"] = storage  # переменная окружения важнее .env
    subprocess.run(["docker", "compose", *args], cwd=HERE, env=env, stdin=stdin, check=True)


def wait_started(since, timeout=600):
    end = time.time() + timeout
    while time.time() < end:
        log = subprocess.run(["docker", "logs", "--since", str(int(since)), HCM],
                             capture_output=True, text=True, errors="replace")
        if "Server started." in log.stdout + log.stderr:
            return
        time.sleep(3)
    sys.exit("Сервер HCM не запустился, смотрите: docker logs " + HCM)


def console(command, done, confirm=True, timeout=1200):
    """Выполняет команду x-shell и ждёт строку done. Возвращает вывод."""
    print(">>", command, flush=True)
    pid, fd = pty.fork()
    if pid == 0:
        os.execvp("docker", ["docker", "attach", "--sig-proxy=false",
                             "--detach-keys=ctrl-p,ctrl-q", HCM])
    steps = [("xsh>", command)] + ([("Y/N", "y")] if confirm else []) + [(done, None)]
    time.sleep(1)
    os.write(fd, b"\r")
    buf, out, end = "", "", time.time() + timeout
    while steps and time.time() < end:
        if not select.select([fd], [], [], 1)[0]:
            continue
        part = os.read(fd, 65536).decode("utf-8", "replace")
        buf += part
        out += part
        m = re.search(steps[0][0], buf)
        if m:
            buf = buf[m.end():]
            answer = steps.pop(0)[1]
            if answer:
                time.sleep(0.4)
                os.write(fd, (answer + "\r").encode())
    os.write(fd, b"\x10\x11")
    os.close(fd)
    os.waitpid(pid, 0)
    if steps:
        sys.exit(f"Команда «{command}» не завершилась за {timeout} с")
    for line in out.replace("\r", "\n").split("\n"):
        if re.search(r"succeeded|failed|Overall", line):
            print("  ", line.strip(), flush=True)
    if re.search(r"Task '\w+' failed", out):
        sys.exit("Смотрите журналы: docker exec " + HCM + " ls -t /WebsoftServer/Logs")
    return out


def main():
    print("1. База данных")
    compose("up", "-d", "--wait", "db")
    with open(os.path.join(HERE, "mssql/create.sql")) as sql:
        compose("exec", "-T", "db", "bash", "-c",
                '/opt/mssql-tools18/bin/sqlcmd -I -b -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD"',
                stdin=sql)

    print("2. Первый запуск HCM на файлах: сервер готовит стартовые данные")
    t = time.time()
    compose("up", "-d", "hcm", storage="xml")
    wait_started(t)

    print("3. Структура базы")
    subprocess.run(["docker", "exec", HCM, "sed", "-i", "s|^#DB-STORE-HOOK:|DB-STORE-HOOK:|",
                    "/WebsoftServer/xHttp.ini"], check=True)
    console("db init", r"Task 'InitializeDatabase' (succeeded|failed)")

    print("4. Запуск на MSSQL и перенос данных")
    t = time.time()
    compose("up", "-d", "hcm", storage="mssql")
    wait_started(t)
    # Объекты и файлы переносим по очереди. Общая команда "db migrate from xml" запускает
    # обе задачи сразу, и после завершения короткой у длинной пропадает кэш (890 ошибок).
    for data, task in (("objects", "MigrateFileSystemTables"), ("blobs", "MigrateLocalBlobs")):
        out = console(f"db migrate from xml data {data}", rf"Task '{task}' (succeeded|failed)")
        if not re.search(r"Migration Errors:0\b", out):
            sys.exit("Перенос завершился с ошибками")
        t = time.time()
        compose("restart", "hcm", storage="mssql")
        wait_started(t)

    print("5. Перестроение каталогов")
    console("rctg start", r"Indexes rebuilt")
    print("Готово. Проверьте, что в docker/.env стоит HCM_STORAGE=mssql")


if __name__ == "__main__":
    main()
