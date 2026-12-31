# namvuong.me

An open notebook of whatever I'm thinking about. Every post is a **thought**: a quick line, a long piece or a photo. Thoughts fire along a timeline, and the subjects I keep coming back to link up on a **brain map** on their own.

## Your admin page: namvuong.me/adminnam

Everything happens here: posting, editing, deleting, and changing your details.

**One-time setup** (the first time you open the page):

1. The page shows how to make a GitHub key. It takes about 2 minutes: a fine-grained token for your site's repo with **Contents** set to **Read and write**, plus **Actions** as **Read-only** if you want "it's live" updates.
2. Paste the key and choose a **code** of at least 10 characters. A short phrase works well, like `purple-noodle-bridge-42`.
3. Tap **Lock it in**.

**From then on, on any device:** open namvuong.me/adminnam, type your code, and you're in. Tick **Keep me logged in on this device** on your own phone or laptop. Otherwise you stay logged in until you close the tab.

How the code works: your GitHub key is scrambled with your code inside your browser, and only that scrambled copy is saved to the site (as `admin-lock.json`). Typing the right code unscrambles it. Anyone can find the page, so a long code is what keeps it yours. Don't reuse a password from somewhere else.

**The tabs:**

- **Write:** type a thought (a title is optional), add photos with the toolbar, optionally set a mood, pin it or save it as a draft, then **Post** (or press ⌘/Ctrl + Enter). The page shows when it's live, usually about a minute later. A daily prompt sits at the top if you need a nudge, and unfinished writing is kept on the device.
- **Posts:** every post. Tap one to edit it, or delete it (tap the trash can twice).
- **Details:** name, tagline, bio, the "Currently" cards, avatar, banner, location, link, email and accent color.
- **Settings:** change your code, replace the GitHub key when it expires, or lock this device.
- **Lock:** logs you out on this device. On a phone it's under Settings.

Once you're in, the site shows owner buttons on that device: **Write**, **Edit** on every post, **Edit profile**, a daily prompt in the sidebar, and confetti on streak milestones. Visitors never see them.

To change the address, set `"adminPath"` in `site.config.json` (for example `"secret-desk"` makes it namvuong.me/secret-desk).

### Topics are automatic

You never tag anything. Each time the site rebuilds, it reads all your posts and finds the subjects that show up across several of them, such as "rust", "running" or "side-projects". It gives each post up to three of them. Those become the #topics on each post, the topic pages, **Connected thoughts** under each post, and the **brain map**. The more you write, the better the topics get.

If you ever want to force a topic onto a post, add a `tags: something` line between the `---` lines at the top of the file. You never need to.

## What visitors see

- A timeline of thoughts, numbered #001, #002 and so on, grouped by day
- **Snapshots** (every photo) and the **Brain map**
- Search (press `/`), a **Random** button, and **From the vault** (a random old thought)
- **All thoughts**: a list of everything you've posted, by month. An RSS feed is still at /feed.xml for feed-reader apps, linked from the small footer.

## One-time setup (about 15 minutes)

### 1. Put the code on GitHub
Create a repository on GitHub, for example `namvuong.me`. Then, from this folder:

```bash
git init && git add . && git commit -m "First version"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/namvuong.me.git
git push -u origin main
```

Optional: set `"repo": "YOUR-USERNAME/namvuong.me"` in `site.config.json`. If you don't, the admin page asks for it during setup.

### 2. Turn on GitHub Pages
In the repo, go to **Settings → Pages** and set **Source** to **GitHub Actions**. The included workflow rebuilds the site every time something changes. You can watch it run under the **Actions** tab.

### 3. Point namvuong.me at it
In **Settings → Pages → Custom domain**, enter `namvuong.me`. Then, wherever you bought the domain, add these DNS records:

| Type | Name | Value |
|---|---|---|
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| CNAME | www | YOUR-USERNAME.github.io |

DNS changes can take anywhere from a few minutes to a few hours to spread. Once GitHub shows the domain check as successful, tick **Enforce HTTPS**.

### 4. Clear out the samples
Go to namvuong.me/adminnam, do the one-time setup, then open **Posts** and delete the five sample posts.

## Research papers

namvuong.me/research lists the longform papers. To add one, put the PDF in `public/research/` and add an entry to `research.json`.

## For tinkering (optional)

- Posts are plain Markdown files in `posts/`. You can still add or edit them directly on GitHub.
- `npm install`, then `npm run dev`, gives a local preview at http://localhost:4000. You need Node 20 or newer.
- The look lives in `src/style.css`, the admin page in `src/write.js` and `src/write.css`, and the build (including how topics are found) in `build.js`.
