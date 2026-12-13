# Wardrobe app maintenance

For every user-facing release, update `APP_VERSION` in `index.html` using `YYYY.MM.DD.N` (N increments for each release that day). Use the same version in the final user-facing change summary and bump cache query strings for any changed JS/CSS assets. Settings displays the running HTML version via `window.wardrobeAppVersion`; never report a commit as deployed unless verified. Keep one release version across related commits. Preserve user authentication and unsynchronized wardrobe data.
