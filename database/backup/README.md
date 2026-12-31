# Database backup directory

- **Daily backups** (`YYYY-MM-DD_HHMMSS/`) and backups made by hand (`backup_YYYYMMDD_HHMMSS.dump`), unless `CAMPUS_BACKUP_DIR` in `.env` points elsewhere. They hold personal data, so git ignores them: never commit one.
- **Initial or demo data**: optional SQL files to seed a known state. These are not ignored, so keep real data out of them.

Restore with:

```bash
./infra/scripts/run.sh db restore database/backup/YYYY-MM-DD_HHMMSS
```

Details: [docs/DATABASE.md](../../docs/DATABASE.md#backup-and-restore).
