# Database backup directory

- **Backups** made by `./infra/scripts/run.sh db backup` (`backup_YYYYMMDD_HHMMSS.dump`). They hold personal data, so git ignores them: never commit one.
- **Initial or demo data**: optional SQL files to seed a known state. These are not ignored, so keep real data out of them.

Restore with:

```bash
./infra/scripts/run.sh db restore database/backup/backup_YYYYMMDD_HHMMSS.dump
```

Details: [docs/DATABASE.md](../../docs/DATABASE.md#backup-and-restore).
