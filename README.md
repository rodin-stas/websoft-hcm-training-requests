# Заявки на внешнее обучение (Websoft HCM)

## Стенд

Нужны Docker, образ `websoft/hcm` (с портала клиентов Websoft) и около 5 ГБ свободной памяти в Docker. Лицензия: по умолчанию берётся демонстрационная из образа; свою положите в `docker/hcm/license.xfpx`.

Первый запуск (на пустых томах):

```bash
cp docker/.env.example docker/.env
```

Задайте в `docker/.env` пароль `MSSQL_SA_PASSWORD`, затем:

```bash
python3 docker/init.py
```

Скрипт создаёт базу, запускает HCM, переносит в MSSQL стартовые данные и перестраивает каталоги. Дальше стенд поднимается обычной командой:

```bash
docker compose -f docker/docker-compose.yml up -d
```

Портал: http://localhost:8090. MSSQL: `localhost,14333`, база `WTDB`. Оба порта открыты только на этой машине.

