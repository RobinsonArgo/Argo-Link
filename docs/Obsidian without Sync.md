# Obsidian without paying for Sync

Obsidian itself is free. Sync (a paid monthly add-on) only matters if you want your notes on more than one device. On a Mac and iPhone, iCloud Drive does it for free.

## Mac only (simplest)
Keep the vault in `~/Study Vault` (the installer's default). Nothing syncs, and nothing needs setting up. Back it up with Time Machine or by copying the folder now and then.

## Mac + iPhone, free, with iCloud
1. On the iPhone, install Obsidian, open it, and create any vault with **Store in iCloud** turned on. This creates Obsidian's iCloud folder.
2. On the Mac, wait a minute for iCloud, then run the installer and choose **iCloud Drive, Obsidian folder** (or move an existing Study Vault into iCloud Drive → Obsidian).
3. On the iPhone, open the Study Vault from Obsidian's vault list.

Notes:
- The 7am job needs Full Disk Access for `/bin/zsh` when the vault is in iCloud (System Settings → Privacy & Security → Full Disk Access).
- iCloud keeps the `.claude` folder in sync too. That's fine; it's only used on the Mac.
- Don't open the same note on both devices at the same moment, or iCloud may make a "conflicted copy".

## Other free options
- **Obsidian Git** (a free community plugin) backs the vault up to a private GitHub repository. Good for history and backups; works on Mac and, more slowly, on phones.
- **Syncthing** syncs folders between computers and Android, for free, without a cloud account.
