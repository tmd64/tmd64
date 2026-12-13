const fs = require('node:fs');
const path = require('node:path');

const option = name => {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
};
const blogUrl = option('--blog-url') || process.env.BLOG_URL;
const readmePath = path.resolve(option('--readme') || path.join(__dirname, 'README.md'));
const catalogSource = option('--catalog') || process.env.CATALOG_URL || (blogUrl && `${blogUrl.replace(/\/$/, '')}/catalog.json`);
const START = '<!-- BLOG-POSTS:START -->';
const END = '<!-- BLOG-POSTS:END -->';

async function main() {
  if (!blogUrl || !catalogSource) throw new Error('Set BLOG_URL or pass --blog-url https://your-blog.example/');
  const base = new URL(blogUrl);
  if (!['http:', 'https:'].includes(base.protocol)) throw new Error('Blog URL must use HTTP or HTTPS');
  let catalog;
  if (/^https?:\/\//i.test(catalogSource)) {
    const response = await fetch(catalogSource);
    if (!response.ok) throw new Error(`Could not load catalog: HTTP ${response.status}`);
    catalog = await response.json();
  } else {
    catalog = JSON.parse(fs.readFileSync(path.resolve(catalogSource), 'utf8'));
  }
  if (!Array.isArray(catalog)) throw new Error('Catalog must be an array');
  const eligible = catalog.filter(p => p && p.available !== false && !p.password_required && p.title && p.level && p.slug);
  const byDate = (a, b) => (b.first_added_at || b.date || '').localeCompare(a.first_added_at || a.date || '') || a.title.localeCompare(b.title, undefined, { numeric: true });
  const posts = eligible.filter(p => p.type !== 'writeup' || p.category === 'ctf-competitions').sort(byDate).slice(0, 5);
  const htb = eligible.filter(p => p.type === 'writeup' && (p.category === 'training' || (p.category === 'task' && p.level === 'sherlock'))).sort(byDate).slice(0, 5);
  const escape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\|/g, '&#124;').replace(/\[/g, '&#91;').replace(/\]/g, '&#93;');
  const table = (title, entries) => {
    const rows = entries.map((p, i) => {
      const href = `${base.href.replace(/\/$/, '')}/#post/${encodeURIComponent(p.level)}/${encodeURIComponent(p.slug)}`;
      const kind = p.category === 'training' ? 'HTB Challenge' : p.level === 'sherlock' ? 'HTB Sherlock' : p.category === 'ctf-competitions' ? 'CTF Competition' : 'Post';
      const date = /^\d{4}-\d{2}-\d{2}$/.test(p.date || '') ? `${p.date}${p.date_source === 'git-first-added' ? '<sup>&#8224;</sup>' : ''}` : '&#8212;';
      return `| ${i + 1} | [${escape(p.title)}](${href}) | ${kind} | ${date} |`;
    });
    return `### ${title}\n\n| # | Name | Type | Date |\n|---|---|---|---|\n${rows.length ? rows.join('\n') : '|  | No entries yet |  |  |'}`;
  };
  const withoutDates = [...posts, ...htb].some(p => !/^\d{4}-\d{2}-\d{2}$/.test(p.date || ''));
  const gitDates = [...posts, ...htb].some(p => p.date_source === 'git-first-added');
  const section = `${START}\n<table>\n<tr>\n<td valign="top" width="50%">\n\n${table('Latest Posts', posts)}\n\n</td>\n<td valign="top" width="50%">\n\n${table('Latest HTB', htb)}\n\n</td>\n</tr>\n</table>${gitDates ? '\n\n<sup>&#8224;</sup> Date first added to Git; it may differ from the writing date.' : ''}${withoutDates ? '\n\nEntries without a date are listed alphabetically after dated entries.' : ''}\n${END}`;
  const readme = fs.readFileSync(readmePath, 'utf8');
  const start = readme.indexOf(START), end = readme.indexOf(END);
  if (start < 0 || end < start || readme.indexOf(START, start + START.length) !== -1 || readme.indexOf(END, end + END.length) !== -1) throw new Error('README must contain exactly one matching pair of blog markers');
  const updated = readme.slice(0, start) + section + readme.slice(end + END.length);
  if (updated !== readme) fs.writeFileSync(readmePath, updated, 'utf8');
  console.log(`Updated ${readmePath}: ${posts.length} posts, ${htb.length} HTB writeups`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
