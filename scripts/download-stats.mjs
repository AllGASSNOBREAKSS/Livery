/**
 * Download counts for every published Livery installer, from GitHub's release assets.
 * Usage: node scripts/download-stats.mjs [owner/repo]   (uses GITHUB_TOKEN if set, public API otherwise)
 */
const repo = process.argv[2] || 'AllGASSNOBREAKSS/Livery';
const headers = { Accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100`, { headers });
if (!res.ok) throw new Error(`GitHub API ${res.status}`);
let total = 0;
for (const r of await res.json()) {
  for (const a of r.assets.filter((x) => /setup\.exe$/i.test(x.name))) {
    total += a.download_count;
    console.log(`${r.tag_name.padEnd(10)} ${a.name.padEnd(36)} ${a.download_count}`);
  }
}
console.log(`total installer downloads: ${total}`);
