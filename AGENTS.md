# Repository Agent Instructions

1. **Read `HANDOFF.md` First:** Before inspecting or changing code, read `HANDOFF.md` in full to understand PrismDeck's purpose, architecture, Zero-ASAR safety rules, platform-specific quirks, and current verified state.
2. **Update `HANDOFF.md` Every Session:** Whenever you make changes, add new features, remove/refactor code, or discover platform quirks, update `HANDOFF.md` (*Session Log*, *Current Verified State*, *Changelog*, and *Next Priorities*) **before** committing and pushing.
3. **Verify Before Claiming Done:** Run `npm test` (and `npm run build:desktop` if modifying `src/desktop/`) and verify affected targets live after your final edit.
4. **Git Identity & Safety:** Keep commits authored as `ALLGASSNOBREAKSS <137570698+AllGASSNOBREAKSS@users.noreply.github.com>`. Never unpack/modify host app `app.asar` or signed binaries.
