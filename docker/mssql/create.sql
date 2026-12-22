-- Пустая база под HCM. Таблицы создаёт сам сервер командой "db init" в x-shell.
-- Файловые группы BLOBS, IDX и FT_IDX обязательны: без них "db init" падает
-- с ошибкой 1921 "Invalid filegroup 'BLOBS' specified".
IF DB_ID(N'WTDB') IS NULL
BEGIN
    CREATE DATABASE WTDB
        ON PRIMARY          (NAME = N'WTDB',   FILENAME = N'/var/opt/mssql/data/WTDB.mdf'),
        FILEGROUP [BLOBS]   (NAME = N'BLOBS',  FILENAME = N'/var/opt/mssql/data/WTDB_blobs.ndf'),
        FILEGROUP [IDX]     (NAME = N'IDX',    FILENAME = N'/var/opt/mssql/data/WTDB_idx.ndf'),
        FILEGROUP [FT_IDX]  (NAME = N'FT_IDX', FILENAME = N'/var/opt/mssql/data/WTDB_ft_idx.ndf')
        LOG ON              (NAME = N'LOG',    FILENAME = N'/var/opt/mssql/data/WTDB.ldf')
        COLLATE Cyrillic_General_CI_AS;
    ALTER DATABASE WTDB SET RECOVERY SIMPLE;
    ALTER DATABASE WTDB SET ALLOW_SNAPSHOT_ISOLATION ON;
    ALTER DATABASE WTDB SET READ_COMMITTED_SNAPSHOT ON;
END
GO
