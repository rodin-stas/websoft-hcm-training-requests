#!/bin/bash
# Прописывает подключение к MSSQL в штатный конфиг и запускает сервер HCM.
set -e
cd /WebsoftServer
CFG=spxml_unibridge_config.xml
set_key() { sed -i "s|key=\"$1\" value=\"[^\"]*\"|key=\"$1\" value=\"$2\"|" "$CFG"; }
set_key DBType MSSQL
set_key ConnectionString "Server=db;TrustServerCertificate=True"
set_key Database WTDB
set_key Username sa
set_key Password "$MSSQL_SA_PASSWORD"
# Хранилище включается строками DB-STORE-HOOK. Первый запуск идёт на файлах (xml),
# его включает init.py; рабочий режим: HCM_STORAGE=mssql.
if [ "$HCM_STORAGE" = "mssql" ]; then
  set_key TrashDatabase ""
  sed -i 's|^#DB-STORE-HOOK:|DB-STORE-HOOK:|' xHttp.ini
fi

# Без файла лицензии в корне сервер не стартует. Своя лицензия (docker/hcm/license.xfpx,
# в git не попадает) важнее демонстрационной, которую Websoft кладёт в образ.
if [ -f /opt/stand/license.xfpx ]; then
  cp /opt/stand/license.xfpx license.xfpx
else
  cp custom/license/demo_license.xfpx demo_license.xfpx
fi

exec ./xhttp.out
