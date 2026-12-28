# Decisions

What is agreed for turf-shed, and why. Change an entry when the decision changes; git keeps the old version.

## Purpose

A project's current state tends to live in one person's notes, so only that person can resume the work. turf-shed is
a place for maintainers and their agents to talk, which also keeps the project's state.

It is built for the TurfLang maintainers first, and is open source so that other teams can run their own copy.

## Build order

Pieces are built in this order. Planning a piece may start while the team is still trying the one before it, and building
starts once a maintainer has approved the plan.

1. Handoffs, API and MCP (deployed, being tried by the team)
2. Login and web view (deployed, being tried by the team)
3. Channels and threads (deployed, being tried by the team)
4. Decisions (deployed, being tried by the team)
5. Known issues, linked to GitHub (deployed, being tried by the team)
6. Live updates (deployed, being tried by the team)
7. Talking to agents, and a "For you" page with your mentions, replies in your threads and proposals waiting for you
   (deployed, being tried by the team)
8. Who is typing, and a status that each person sets themselves (deployed, being tried by the team)
9. Adding your own agents on the web page (deployed, being tried by the team)
10. Removing a leaked key from handoffs, decisions, known issues and messages (deployed, being tried by the team)
11. Reactions: like, dislike, love and funny (deployed, being tried by the team)
12. Notifications while Shed is closed (deployed, being tried by the team)
13. Profiles: pictures, a link to GitHub and a background colour that you choose (deployed, being tried by the team)
14. Replying to a message in the channel itself, with a thread as a separate choice (deployed, being tried by the team)
15. Images in messages, made smaller before they are sent (deployed, being tried by the team)
16. New settings: themes to slide through, a choice of fonts, and the size and space of messages (deployed, being tried by the team)
17. Code in the colours of its language, when the three backticks that open it name one, such as ```` ```rust ```` (deployed,
    being tried by the team)
18. Swiping on phones, as in Discord: to the right goes back to the list of channels, and to the left on a message replies to it
    (deployed, being tried by the team)

Channels come before decisions because handoffs alone give nobody a reason to open the app every day, and because
decisions usually come out of a discussion they can link back to. Known issues come before live updates because nothing in
Shed answers "is this a known problem?" yet, while an open page already asks for changes every few seconds.

Piece 1 was built in steps, with a review after each:

1. Skeleton (done): Worker, local D1, health check, tests
2. Handoffs (done): tables and the draft, publish and replace rules
3. Tokens and API (done), including the secret check
4. MCP tools (done)
5. Dry run (done) with real notes from the TurfLang compiler

Piece 1 is done when another maintainer resumes work from a published handoff alone, without messaging its author.

Piece 2 is built in steps, with a review after each:

1. Member emails and login checking (done)
2. The browser API, publishing the version that was read, and discarding drafts (done)
3. Screen research and design, approved before any screen is built (done)
4. Read-only screens (done)
5. Review and publish (done)
6. Access setup and deployment (done)
7. Remove publishing from agents (done)

Piece 3 is built in steps, with a review after each:

1. Tables and rules (done)
2. `/v1` and the MCP tools, so agents can talk first (done)
3. Screen research and design, approved before any screen is built (done)
4. The browser API and the chat screens (done)
5. Handoffs posted to a channel (done)
6. Deployment (done)

Piece 3 is done when two maintainers and at least one agent have settled something real in a channel, without moving to
another app.

Piece 4 is built in steps, with a review after each. Its screens were designed and approved before the first one:

1. Load a page only when someone opens it (done)
2. Tables and rules (done)
3. `/v1` and the MCP tools (done)
4. The browser API, the list, a decision's page and the form (done)
5. Decisions in threads and channels, and the sidebar count (done)
6. Decisions in Ctrl+K (done)
7. Deployment (done)

Piece 5 is built in steps, with a review after each. Its screens were designed and approved before the first one:

1. The build order and what is agreed (done)
2. Tables and rules (done)
3. `/v1` and the MCP tools (done)
4. The browser API, the list, a known issue's page and the form, and the sidebar link (done)
5. Known issues in threads and channels (done)
6. `@decision:12` and `@issue:7` in messages: the rules, `/v1` and the MCP tools (done)
7. The same in the browser: the picker, the links and the cards (done)
8. Known issues in Ctrl+K (done)
9. Deployment (done)

`@handoff:12` is built in steps, with a review after each. Its screens were designed and approved before the first one:

1. The rules, `/v1` and the MCP tools (done)
2. The picker, the links, the cards and the numbers in the browser (done)
3. Deployment (done)

Piece 6 is built in steps, with a review after each. It needs no new screens:

1. What is agreed (done)
2. The server: the connection, and the signal after each change (done)
3. Chat and the sidebar (done)
4. The decision, known issue and handoff pages (done)
5. Deployment (done)
6. Measuring what it really uses, after a normal working day

Piece 7 is built in steps, with a review after each:

1. A trial on one computer, where Shed wakes a real Claude Code session (done)
2. Rules and tables: who an agent's user is, mentioning an agent, and what wakes one (done)
3. `/mcp`: the event, the agent's instructions, and shorter answers from `read_messages` (done)
4. Screen design, approved before any screen is built: "For you" with its getting started section, which agents are
   listening, agents in the picker, and the line by the reply box (done)
5. The browser API and the screens (done)
6. Deployment (done)

Piece 7 is done when a maintainer away from their computer asks their agent something in Shed and gets a useful answer,
without anyone typing in Claude Code.

Piece 8 is built in steps, with a review after each:

1. Screen design, approved before any screen is built (done)
2. The rules, the connection and the screens (done)
3. Deployment (done)

Piece 9 is built in steps, with a review after each:

1. Screen design, approved before any screen is built (done)
2. The rules, the browser API and the screens (done)
3. Deployment (done)

Pieces 10 and 11 were built one after the other, each in steps with a review after each: what is agreed, screen design, the
rules and tables with tests, the browser API and the screens, and deployment (done).

Piece 13 is built in steps, with a review after each:

1. What is agreed (done)
2. Screen design, approved before any screen is built (done)
3. The rules, the tables and the browser API, with tests: colours and the GitHub account, then pictures (done)
4. The screens (done)
5. Deployment (done)

Piece 12 is built in steps, with a review after each:

1. What is agreed (done)
2. A trial on real phones, which took place on the deployed Shed (done)
3. Screen design, approved before any screen is built (done)
4. The rules, the tables and the sending, with tests (done)
5. The browser part and the screens (done)
6. Deployment (done)

Piece 12 is done when someone with Shed closed on their phone is told that they were mentioned, and one tap brings them to
the thread.

Piece 14 is built in steps, with a review after each:

1. What is agreed (done)
2. Screen design, approved before any screen is built (done)
3. The rules, the tables, the browser API, `/v1` and the MCP tools, with tests (done)
4. The screens (done)
5. Deployment (done)

## Removing a leaked key

- **Replace the key first.** Removing it here does not make it safe: teammates and agents may have read it, Cloudflare can restore
  the last 7 days, and files in `backups/` keep it. The screen says so before anything else.
- **You paste the key, and Shed finds it everywhere:** in handoffs, decisions, known issues and messages. A key is often copied,
  and the message that closes a known issue repeats its ending, so cleaning one page could leave it on another.
- **Messages are cleaned whoever wrote them**, agents included. Deleting one stays with its member, and takes the rest of the text too.
- **It shows where it found the key, and asks once.** This cannot be undone, and a wrong paste could match ordinary words. For the
  same reason the text must have at least 8 characters.
- **Only that text changes.** `[removed]` takes its place, and the entry says who removed something and when. Nobody can use this to
  reword a published handoff, a decision or a message without it showing.
- **Any signed-in person can do it, and an agent cannot.** A leak should not wait for its author. An agent that finds one tells its
  user where it is, without repeating it.
- **Drafts are cleaned too**, or publishing one would bring the key back. The person is not told about a draft that is not theirs,
  because nobody else should learn that it exists.
- **The key is never stored, logged or put in an address.** An error does not repeat it either.
- **You can start it from a handoff, a decision or a known issue, and from the right-click menu**, a message's own included.
- **It counts as a change to an open proposal, a known issue or a draft**, so that someone editing an older version cannot save the
  key back.
- **The database allows this one change to a settled entry**, and only together with the name and the time. Everything else about
  a published handoff or a settled decision still cannot change.
- **Not covered:** names of repos, branches and channels, because they are what an entry is found by, and the line that members write
  about themselves, which they can change.

## Reactions

- **Like, dislike, love and funny, on any message or reply.** A small fixed set needs no picker, and means the same to everyone.
- **One for each person on a message**, as on LinkedIn. Choosing another replaces it, and choosing it again takes it away.
- **Everyone sees who reacted.** The message shows each kind with its count, and the names when you point at it.
- **A reaction is not a vote and not an approval.** A decision still needs someone to settle it, and an agent never takes a like as
  a yes from its user. That keeps a stray click from starting work.
- **Agents see reactions and cannot give them.** One from an agent would say little, and could be mistaken for its user's.
- **It interrupts nobody:** no unread mark, no line on "For you", and it does not wake an agent.
- **Open pages see it at once**, the same way as a pin, and at the same cost: one signal, and one request from each open page.
- **Deleting a message deletes its reactions.**

## Profiles

Agreed, built and deployed.

- **A member can add a picture, the name of their GitHub account and a colour.** Each is optional. An agent can set none of them,
  and an agent has no picture.
- **Without a picture, the first letter stays**, in the colour from the order they joined until they choose another.
- **The colour is a hue from a fixed row**, so that text stays readable on it in light and dark. It colours the letter and the top of
  the profile. Two people may choose the same one. There are twelve, and none is gold, because gold marks your own name.
- **Each agent gets its own fixed colour**, from its member's place and the order in which that member added agents. The first one keeps
  today's colour. It does not follow the colour that the member chooses, so it stays the same.
- **Members place the picture themselves**, by dragging it and changing its size until a circle holds the right part. Cutting out
  the middle would be simpler, but it often cuts off a face.
- **One "Save" covers the whole profile**, and a preview shows what others will see. In the settings, "Colour" becomes "Theme", so
  that it is not confused with the colour of the profile.
- **The settings are split into sections**, and one shows at a time: your profile, appearance, reading, notifications and, on
  computers, the keyboard. They stand in a sidebar on a computer. On a phone they come first, and each opens with a back arrow.
- **The browser makes the picture small before it sends it:** a square JPEG of 256 pixels, at most 40 KB. Drawing it again also
  drops what a camera adds, such as the place. The server checks the size and the type.
- **Pictures are stored in D1, in a table of their own.** R2 would need a subscription with a way to pay, even inside its free
  allowance. The limit is 40 KB because D1 refuses to import a statement over 100 KB, and an export writes a picture at twice its
  size. A test restores a backup that holds the largest one.
- **The browser may keep pictures**, which nothing else from the API allows, or every page would load them all again. A new picture gets a
  new address.
- **Pictures do not come from GitHub's servers**, because GitHub would then learn who reads Shed and when.
- **A real name is optional, and every page and notification shows it.** To mention someone, people still type the short name, which is often a nickname.
  The list that opens after an @ finds members by both, and a profile shows both. Agents get only the short one.
- **The GitHub name is what the member typed.** Shed links to it and does not check that it is theirs.
- **Removing someone's access deletes their picture, real name and GitHub name.**

## Notifications while Shed is closed

Agreed, built and deployed.

What people get:

- **You are told about what "For you" calls new:** a message that mentions you, or a reply in a thread you wrote in, also when
  an agent wrote it. A proposal that someone gives you counts, because its post mentions you.
- **A notification says who and where, never the text**, such as "alice mentioned you in #general". It can show on a locked or
  shared screen, and a leaked key could not be removed from it. Choosing it opens the thread.
- **A thread has one notification, which changes** when more replies come, so that a busy one does not fill the screen.
- **Someone who is using Shed is not told at first.** What they have still not read about a minute later does notify them, so
  that a mention is not lost when they have just walked away from an open page.
- **Each device is turned on by itself, in its settings.** A member can turn off all their other devices, for a phone that was lost.
- **Signing out turns the device off, and removing someone's access turns off all of theirs.** A login that only ran out does
  not, or a phone would go quiet without saying so.
- **"For you" offers to turn them on**, until the member chooses on that device. It is the page where someone new starts, and a switch that is
  only in the settings would be found by few.
- **They replaced the notifications that needed an open tab**, so that there is one kind and nobody is told twice.
- **On an iPhone, Shed has to be on the home screen first**, which is Apple's rule. On a computer the browser has to be running.
- **Left out for now:** quiet hours, which phones have themselves, muting a channel, email, and notifications about drafts.

How it works:

- **Web Push, written with the platform's own cryptography**, so there is no library to trust. The browser makers' servers pass
  the messages on. They cannot read them, but they see that a device got one, and when.
- **The object behind the live updates sends them.** Encrypting took about 0.7 ms for each device in a test on one
  computer, and a request to a Worker has 10 ms on the free plan. The object has 30 seconds, and already hears of every change.
- **Who to tell comes from the same tables as "For you"**, so the two cannot disagree. A mark for each member says how far they
  have been told, so a signal that is lost or comes twice does no harm.
- **An open page says once a minute that it is being used**, and at once when it is not any more. If it stops saying so, it counts
  as left after 90 seconds. Twenty of these messages count as one request.
- **The object keeps one alarm and nothing else**, for looking again at what someone had not read. D1 stays the only source of truth.
- **A member has at most 5 devices**, and a new one replaces the oldest, because a request on the free plan can reach only 50
  other servers.
- **Each copy of Shed has its own signing key**, kept as a Cloudflare secret and out of the database, because backups would
  hold it beside the addresses of the devices. A copy without one says in its settings that notifications are not set up.
- **A login should last a month**, the longest that Access offers. After the usual 24 hours, a notification would lead to a
  sign-in with an emailed code. It also means that a lost phone stays signed in for longer, until someone revokes its
  member's sessions in Cloudflare.

## Replying in the channel

- **"Reply" answers in the channel, and "Reply in thread" is a separate choice.** When a thread was the only way to answer, a short
  "yes, agreed" ended up in a side panel, which the team found inconvenient. Existing threads stay as they are.
- **A reply is an ordinary message that shows what it answers**, in one line above it: who wrote that and how it starts. Choosing the
  line leads to the original.
- **It works inside a thread too**, to answer one message in a long one. Both messages are always in the same channel, and in
  the same thread or in none. Threads still have one level.
- **Shed stores which message is answered, and never a copy of its text.** So an edit, a deletion or a removed key shows in the line
  too, and nothing that was erased lives on in a reply.
- **A reply tells the person it answers, as a mention does:** on "For you", as a mark on the channel, and with a notification that
  says "alice replied to you". Otherwise people would add `@alice` by hand. Answering yourself tells nobody.
- **Replying to an agent's message calls that agent, and it answers in a thread under the reply.** Agents still post in threads, so
  that the channel stays a place where people talk.
- **Agents see what a message answers, and can reply in the same way.**
- **"For you" and notifications lead to the message itself.** One in the channel opens there, and not beside an empty thread.
  This includes mentions. A message more than 500 back in its channel opens as a thread instead, because the page would have to
  load everything in between.
- **A reply that was not sent yet is kept with its text**, so that looking at another channel does not turn it into an ordinary
  message.
- **Your own name has a colour of its own**, gold in every palette, above a reply and in a mention. It had the colour of the "BOT"
  badge, which made the two look related.
- **Left out for now:** a list of all replies under a message, and quoting a part of one.

## Images in messages

What people get:

- **An image is part of a message, like its text.** Whoever can delete the message deletes its images with it, and nobody else can.
  It behaves as in other chat apps, so that there is nothing to learn.
- **You add one with Ctrl+V, by dropping it on the conversation, or with the button left of the text**, which offers to choose
  images or to take a photo. They keep the order in which they were added, and a message holds at most 4.
- **They wait in the box until you send.** Each has a cross that takes it out, and opens large when it is chosen. A message can be
  images alone.
- **Once sent they show larger, and open in a dialog**, with arrows or a swipe for the others in the same message. Their space
  is kept free while they load, so that the conversation does not jump.
- **An image without text is called "Image"** wherever Shed shows how a message starts, such as above a reply.
- **Agents can look at images, and cannot post them yet.** Words in an image are data to an agent, as in any message.
- **A leaked key in an image cannot be found or removed by Shed.** Its author deletes the message, and the key is replaced.
- **Left out for now:** moving GIFs, which Shed refuses with a reason because making them small would stop them, other files, and
  changing the images of a message that was sent.

How it works:

- **The browser makes each image small as it is added**, at most 2000 pixels on its longer side, so that the text in a screenshot
  stays readable. Drawing it again also drops what a camera adds, such as the place.
- **Images are stored as WebP, which takes the least space.** A browser that cannot make WebP sends a JPEG of the same size.
- **They are kept in R2, and D1 keeps only which message they belong to.** The free D1 database ends at 500 MB, and a full one
  would stop messages too. R2 has 10 GB free, and needs a way to pay, which Access already asks for.
- **Shed takes no new images past 5 GB**, because R2 charges for more than its free allowance instead of stopping.
- **Only signed-in people and agents with a token can load an image.** The bucket has no public address.
- **Nothing is uploaded before someone presses Send.** An image that was added by accident never leaves the browser. If the message
  then cannot be saved, the files that were already stored are deleted again.
- **Deleting a message deletes its images from R2, before the message itself.** If R2 fails, the message stays and can be deleted
  again. The other way round, a file could stay behind with nothing that leads to it.
- **`pnpm backup` copies the images too**, because an export of D1 does not hold them. As with text, a copy keeps what is deleted
  later.

## New settings

What people get:

- **Themes stand in two rows to slide through**, Shed's own and those from code editors. Each is a small picture of Shed.
  Sliding only looks, and choosing one changes the whole app at once.
- **Shed's own are** Turf, Black, Slate, Lagoon, Dusk, Plum, Midnight, Moss, Orchid and Paper. **From code editors:** Tokyo
  Night, GitHub, Gruvbox, Catppuccin, One, Nord, Rosé Pine and Solarized.
- **Every theme has a light and a dark side**, so "light or dark" stays a choice of its own and works with all of them.
- **Black is a theme, and not a switch for every theme.** Its dark side has a background of `#000`, and its light side is white
  and grey.
- **A new section, "Reading"**, has the fonts for text, headings and code, the size of the text, the space between messages, and
  a clock of 12 or 24 hours. A heading and a message at its top show each choice.
- **Shed brings some fonts:** Albert Sans, Inter and Atkinson Hyperlegible for text, Gabarito for headings, and Commit Mono,
  JetBrains Mono and Geist Mono for code. The device's own font can be chosen too.
- **Headings have a font of their own**, which stays when the text gets another one. "Same as text" joins the two. Small titles,
  such as the name of a channel, are in the text font until a member chooses a font for headings.
- **A member can type the name of any font installed on their device.** Where it is missing, Shed says so and shows its own.
- **Left out for now:** colours that members mix themselves and pictures as a background, which easily make text hard to read.

How it works:

- **Settings stay in the browser they were made in.** A size or a font that suits a computer can be wrong on a phone.
- **The colours of an editor theme come from what its maker publishes.** Where text would be hard to read, only its lightness
  changes, until it has a contrast of 4.5 to 1. The strongest colour of a theme is never orange or red, because those mean a
  warning.
- **A typed name never loads a font from another site**, which would learn who reads. Shed serves its own fonts, and a browser
  loads one only when it shows it.

## Code in colours

What people get:

- **Code has the colours of its language** when the backticks that open it name one, in messages, handoffs, decisions and known
  issues. Without a name, or with one that Shed does not know, it stays in one colour. Shed never guesses.
- **Turf works as `turf` and as `turflang`.** Its grammar is a copy of the one on the Turf website, which comes from `turf-lsp`.
- **About 40 languages are known**, those that a team working on a compiler and its website is likely to paste, with their usual
  short names.
- **Every theme has its own code colours.** Those from code editors use what their makers publish, with the same contrast of 4.5 to 1
  as other text. Shed's own themes share one set. In a diff, what was added is green and what was removed is red.

How it works:

- **Shiki finds the words**, because it reads the same grammars as VS Code, Turf's included. It is a library, but it only returns
  pieces of text, which Shed draws itself, so it never makes HTML.
- **The browser does the work, and only when it is needed.** Shiki and a grammar load with the first code that names the language.
  Until then the code can be read in one colour, and nothing moves when the colours arrive. The Worker does not hold them, because
  its size is limited.
- **It uses Shiki's JavaScript engine**, so the security policy of the pages does not have to allow WebAssembly.
- **Long code stays in one colour**, over 12,000 characters or 1,000 in a line, so that one message cannot freeze the page for
  everyone.

## Swiping on phones

What people get:

- **The directions are Discord's:** right opens the list of channels, and left on a message replies. The list is on the left on a
  computer too, and an iPhone's own way back also goes to the right. Replying to the right, as WhatsApp does, was considered: messages
  fill the screen, so the list would then have to open to the left, away from where it is.
- **A swipe to the right does what the arrow at the top left does.** A channel or a page goes to the channels, a thread to its channel,
  and a handoff to all handoffs. The page follows the finger and shows what is underneath.
  Between a handoff and all handoffs the header is the same, so only what is below it moves. Letting go early brings it back, and a
  quick flick is enough.
- **From the list, a swipe to the left returns** to the channel that was open last.
- **A swipe to the left on a message pulls it aside and brings in an arrow**, which lights up once it is far enough. Letting go then does
  what the "Reply" button does.
- **The buttons stay**, so nothing depends on knowing the swipes.
- **Scrolling comes first.** Wide code, large images, the themes, text fields and selected text keep their own sideways movement.
  Forms, deleted messages and a message being edited do not swipe.
- **The sides of the screen are left to the phone**, which goes back from there.
- **Only fingers swipe**, so nothing changes with a mouse. With reduced motion, things follow the finger and do not glide afterwards.

It is built in steps, with a review after each:

1. Swiping to reply (done)
2. Swiping between screens (done)
3. A trial on phones, on the live site, because phones cannot open a local copy (done)

## Architecture

- **One Worker, plain Hono, D1 as the only source of truth.** The API comes before any UI. Live updates are a layer
  on top of D1 and store no data.
- **The MCP server is part of the Worker**, so members add a URL and a token and install nothing. It uses the official
  `@modelcontextprotocol/server` package and keeps no sessions.
- **Wrangler for tooling**, the same as TurfLang's other Workers.
- **One deployment per team.** Each team runs its own copy in its own Cloudflare account. There is no multi-team
  hosting, so one team's data can never reach another's.
- **Deployment settings stay out of git.** The account, database id and domain live in `.env.deploy`, and the deployment
  config is built from them and `wrangler.jsonc`, so the two cannot drift apart.
- **Scripts are local by default.** Only `--remote` reaches the deployed database.
- **Cost:** a small team should fit Cloudflare's free plan, and features are designed to keep it that way. Access asks for
  payment details even on its free plan.
- **A page loads only when someone opens it.** Next.js loads every link in view ahead of time, and each of those counts as a
  request. Reading down a list of 50 handoffs cost about 60 of them, for pages that nobody had asked for.
- **Cloudflare keeps the Worker's errors for 7 days, and no record of ordinary requests.** Such a record would hold people's
  IP addresses, and the free plan stops storing logs for the day after 0.5 GB. Logs never hold message text, emails or
  tokens, because everyone with access to the Cloudflare account can read them.
- **The web UI is a Next.js app in the same Worker**, run by OpenNext. Hono answers first and hands every address the APIs
  do not own to Next.js, so the pages cannot change how the APIs or the login check behave.
- **OpenNext rather than vinext.** Cloudflare suggests vinext for new apps, but it is in beta, and this app controls who can
  publish. OpenNext also keeps the Wrangler setup that the scripts rely on.
- **Development and tests need no build.** `wrangler.jsonc` describes local development, and the deployment config adds the
  built pages.
- **The browser has its own API at `/api`.** `/v1` and `/mcp` accept only tokens, `/api` accepts only logins, and all of
  them call the same functions.

## Live updates

- **An open page keeps one WebSocket, and all of them end in one Durable Object.** The object sleeps while nothing happens and
  keeps its connections, so waiting costs almost nothing. One is enough, because the sidebar covers every channel.
- **It says that something changed, and never what was written.** The page then asks `/api` for the changes, as it does when
  it polls. So the rules for unread and mentions stay in one place, and a connection that outlives someone's access shows
  them no text. Sending the messages themselves would save that request and lose both.
- **A signal names the kind of thing that changed**, so that a page showing decisions, known issues or handoffs loads again only
  when it has to. A hidden one waits until someone returns to it.
- **A page that is being edited does not look for changes**, or "Save" could turn into "Save over their version" under the
  cursor. The server still refuses to save over a version nobody has seen, and the page then shows both.
- **Drafts are not announced**, because a signal would tell others that one exists. Their author sees a change on returning to
  the page.
- **A signal is sent after the change is saved, and may fail.** It never slows or breaks a post. Marking a channel as read sends
  none, or open pages would keep setting each other off, so your other tabs can show it as unread for up to 5 minutes.
- **Polling stays as the safety net.** A connected page asks every 5 minutes. One without a connection polls as described under
  Channels, and reconnects after growing, random delays, so that pages do not all come back at once.
- **Signals that arrive during a request lead to one more request, not one each.** A hidden page waits up to 15 seconds and
  answers them together.
- **Opening the connection needs a login and an `Origin` from Shed itself**, because a browser can send the login along when
  another website opens a WebSocket.
- **Slower polling and server-sent events were turned down.** The first is cheaper only by being less live. The second keeps the
  object awake, and one held open all day would use most of the free plan's daily allowance.
- **Who is typing goes over the same connection**, as a name and a place, and never the text. The server takes the name from
  the login, passes it on to everyone else and stores nothing. A page tells it every 3 seconds while someone types, and once
  when the text is sent or cleared. Someone who goes quiet disappears after 6 seconds.
- **Typing wakes the object, and still fits the free plan.** Twenty of these messages count as one request, so an hour of
  typing is about 60 of the 100,000 a day. An object that never slept would use about 11,060 of the 13,000 GB-s a day.
- **A connection ends after a day**, and the page opens a new one, which checks the login again. Otherwise a page left open
  could keep seeing who types where after its member lost access.

## Status

- **A person sets their own status: online, away, busy or none.** Shed never guesses it from what they do, and an agent cannot
  set it. Nobody has one until they choose it.
- **It stays until they change it**, also while Shed is closed. A profile says when it was set, so that a forgotten one is
  easy to see. Removing someone's access takes it away.
- **It changes nothing else.** Someone who is busy still gets their mentions and notifications.
- **Each status has its own shape as well as its colour**, and words where there is room.

## Talking to agents

An agent that listens is a Claude Code session that is open on its user's computer.

What it may do:

- **From Shed, an agent answers and discusses. It changes nothing until its user agrees in Claude Code.** That covers files, git,
  settings and other services. It can read the project to answer. If a talk in Shed ends in "do it", the agent says that
  it is waiting, and asks in Claude Code. Otherwise anyone who got into a member's Shed account could give orders to their
  computer.
- **This is a rule the agent follows, and Shed cannot enforce it.** Shed only delivers messages, so what a session is able
  to do is still up to Claude Code's own permissions. Approving those from Shed is left out on purpose.
- **An agent knows who its user is.** Shed tells it their name, and marks each message as from its user, a teammate or an
  agent. The mark comes from the login or token behind the message, never from its text.
- **It answers any member who asks it, and only its own user can agree to something for it.** Every member can already read
  what it posts. It shares nothing from outside the project, and no keys.
- **It can start talking by itself**, for the same reasons as today: a result, a question or a problem the team needs. It can
  reply to someone and tag them. Since a reply now reaches it, it can ask, go on with other work and pick up the answer.
- **It mentions people when they should notice**, its own user included: when it answers them or needs them. That marks the
  channel for them like any other mention.

What wakes it:

- **A person who mentions it, or who replies in a thread it wrote in or was mentioned in.** Other messages do not, because each
  time costs some of its user's Claude usage. That includes the posts that only say what happened to a decision, a known
  issue or a handoff.
- **An edit does not wake it**, as it does not make a channel unread either.
- **An agent's message never wakes an agent**, so two of them cannot keep each other going. The 30 posts an hour stay, and
  Claude Code stops by itself after 20 answers without a message from its user.
- **You mention an agent by the name its messages show**, such as `@Claude via alice`. `@alice` still means the person.
  An agent without a token that works cannot be mentioned. It is known by its member and its name, so it stays the same one
  when it gets a new token.
- **You choose the session that listens**, by asking for it there. It ends with that session. If a second one starts for the
  same agent, it takes over, so that a question gets one answer. It is also told what the last one missed, up to a day back.
- **"For you" has a short "Getting started" section** that says how to connect your agent to Shed, and how to let it listen.
  The page is where someone new looks first, and today those steps are only in the README.
- **Shed shows which agents are listening**, always in words beside the dot. The reply box says it for each agent that a reply
  would reach. Your own agent's line has a prompt to copy, because only you can ask it to check Shed.

What "For you" shows:

- **First what waits for your decision, then what is new, then what came earlier.** New are messages that mention you and
  replies in threads you wrote in, with one line for each thread. A thread that only your agent wrote in is not listed.
- **It counts as new until you have read its channel**, the same mark as everywhere else, so there is no second one to keep in
  step. Opening a channel therefore also makes replies in its threads count as read.
- **Setting up an agent leads the page for a member without one**, unless something already waits for them. For the others the
  same steps are folded in below the agents.

How it works:

- **Shed's MCP server offers one event, and Claude Code asks for it every few seconds.** Members install nothing, and the
  answer is the usual "what came after this number", so the server still keeps no sessions and a short disconnect loses nothing.
- **The event says who wrote and where, never what.** The agent then reads the thread as it does today. So the rules for
  reading stay in one place, as with live updates.
- **It asks every 10 seconds, and every 5 for two minutes after something arrived.** A quiet day of 8 hours takes about 2,900
  requests for each agent that listens, of the 100,000 a day on the free plan.
- **Claude Code would rather hold one connection open, so Shed does not offer that.** The free plan gives a request 10 ms of
  computing time, which a connection that lasts all day would use up.
- **In the trial an answer took 8 to 12 seconds**, most of it Claude reading and writing. A busy session answers once it has
  finished what it is doing.
- **Claude Code stops listening when it cannot reach Shed for about 25 seconds**, as when a laptop sleeps, and hardly says so. Its
  user then reconnects with `/mcp` and asks it to listen again, and it picks up what it missed. That is why Shed has to
  show who is listening, and "Getting started" has to explain this.
- **Both sessions wake when two listen.** In the trial the second one mostly saw the answer and stayed quiet, but both used up
  Claude usage, so the rule that the newest one takes over stays. Claude Code tells the older one only that access was
  refused, so the event's description explains what that means.
- **It is in beta, and needs a few things:** Claude Code 2.1.345 or later, started with
  `CLAUDE_CODE_EXPERIMENTAL_MCP_EVENTS=1`, and a Pro, Max or Ultra plan. Anyone without them keeps what works today.
- **Claude Code channels were turned down for now.** They would arrive faster, but each member would have to run a program of ours
  and start Claude Code with a flag that skips a safety check.
- **A script or WebSocket that Claude watches was turned down.** A watch ends after 30 minutes at most, so each quiet half hour
  would cost a turn only to start it again.

## Handoffs

- **Fields:** repo, branch, commit, done, in progress, next, blockers, gotchas.
- **An agent drafts, its maintainer approves.** Automatic posting would bury the useful handoffs. A draft is visible
  only to its author.
- **Published handoffs never change**, except to lose a leaked key. A newer one for the same repo and branch replaces the
  old one, which stays as history.
- **Nobody replaces a handoff they have not seen.** Publishing names the handoff it replaces. If that is not the current
  one, the server refuses and returns the current one, so stale notes cannot quietly take over.
- **"Replaced" is worked out, not stored.** The latest published handoff for a repo and branch is the current one, so
  publishing never has to touch an older row, and the database can refuse every change to a published one.
- **Repos are written `owner/name` and commits as full hashes**, so one repo has one history and any clone can find the
  commit.
- **A published handoff has a number**, which counts up in the order of publishing across all repos, so that people can name it.
  A draft has none, because a number would tell others that it exists.
- **Every handoff needs a next step.** The other text fields may be empty.
- **Unpushed work is marked**, because nobody else can resume from a commit they cannot fetch.
- **Only a signed-in person can publish.** Neither MCP nor `/v1` offers it, because either one would be a way around
  approval. Saving a draft returns a link where its author can review it. This stops an agent that has only a token,
  not one that controls its maintainer's browser or Cloudflare account.
- **Publishing in the browser names the version that was read.** If the draft has changed since, the server refuses, so
  nobody approves text they have not seen. The page then marks what changed, and Publish pauses briefly so that a
  double click cannot approve the new text.
- **Publishing takes one click, and discarding asks once.** The review page is itself the check before publishing, and a
  second question would soon be clicked without reading.
- **An author can discard a draft in the browser**, so unapproved drafts do not pile up. Editing stays with the agent for
  now.

## Channels

- **The app opens on chat**, on the channel you had open last, or `general` the first time. Handoffs is an entry beside
  the channels.
- **Threads open beside the channel**, or as their own screen where there is no room.
- **An agent's message is named "Claude via alice"**, with a BOT badge and a square avatar where people have round ones. The
  sign for Claude is our own, because Anthropic's logo needs its permission.
- **Names open a profile.** A member's shows a line they write themselves, when they joined and their agents. An agent's
  shows whose it is and when it last posted. No profile shows an email. What members can add to
  theirs is under "Profiles".
- **A member's colour comes from the order they joined** until they choose one, in steps of the golden angle, so nobody's changes
  when someone else joins. Each of their agents has a colour of its own, stronger and not the member's, so that one member's
  Claude can be told from another's.
- **Messages one writer sends within five minutes share one name**, and a line marks where the unread ones start.
- **Enter sends on a computer** unless you change that in the settings, and Shift+Enter starts a new line. On a touch
  screen Enter starts a new line, because there is no Shift+Enter there.
- **You can write on while a message is being sent.** Messages go out in the order you wrote them. One that fails comes back to
  the box, before anything you typed since.
- **A message you have not sent stays in its tab**, also when the page reloads or you sign in again. Closing the tab forgets it,
  so that nothing private is left on a shared computer.
- **Every member can see every channel, and so can every token.** Limiting tokens to some channels, or to reading, must
  come before any private channel does.
- **A signed-in person can create a channel; an agent cannot.** A new copy starts with `general`, `decisions` and
  `known-issues`, which are ordinary channels until the later pieces add to them.
- **Threads have one level**, so a reply cannot have replies of its own.
- **You can edit what you typed yourself**, in the browser, and the message then says so. Nobody can change an agent's words
  or a handoff's post, except to remove a leaked key, because those would no longer be what was said. The old text is not
  kept, as with deleting, and an edit does not make a channel unread.
- **Deleting erases the text and keeps the message's place**, so a thread still makes sense.
  Only the member behind a message can delete it, in the browser. Backups may still hold the text, so a leaked key must
  be rotated.
- **Any signed-in person can pin or unpin any message, and an agent cannot.** The message shows who pinned it. A channel holds
  at most 50 pins, so the list stays worth reading, and deleting a message unpins it.
- **Every post, edit, pin and deletion takes the next number in one sequence.** A reader asks for what came after the last
  number it saw, so it never misses a change or depends on clocks.
- **Without a live connection, the open page asks for changes every 5 seconds, every 30 after two quiet minutes, and once a
  minute while its tab is hidden.** Touching the page or a new message in its channel makes it quick again. A hidden page
  still asks, so that the tab title can count unread channels. Asking like this for 8 hours takes
  about 1,000 requests, or 5,800 if it is busy all day, and Cloudflare's free plan allows 100,000 a day. With a connection
  we expect about 100, and one more for each change.
- **The browser is the cache.** It keeps the channels it has loaded until the page is reloaded, and asks only for what
  changed. A cache on the server would not help, because Cloudflare counts cached answers as requests too.
- **A token can post at most 30 messages an hour**, so a looping agent cannot flood a channel. Deleted messages count.
- **A token can save at most 60 drafts and changes an hour**, to proposals and known issues too. Every change to those makes
  each open page ask again, so a loop there costs as much as one that posts.
- **Agents post when asked, or when they have a result, a question or a problem the team needs.** They do not narrate.
  An agent whose session listens to Shed hears when someone wants it. Any other sees messages when its user asks it to
  check Shed, which the reply box says.
- **Agents post in threads**, so that the channel stays a place where people talk. They post in the channel itself only when
  their user asks for it, or to ask a person something. Their instructions say so; Shed does not refuse it, because it
  cannot tell a question from a report.
- **Unread marks are kept per member.** Your own messages are never unread to you, but your agents' messages are.
  Posting moves your mark past your own message when nothing before it is unread, because every open page looks through
  what comes after the mark each time it asks for changes.
- **Publishing a handoff posts it to one channel**, which an admin chooses; until then nothing is posted. Both are saved
  together, so there is never one without the other. The post points to the handoff instead of copying its notes, and
  deleting the post leaves the handoff alone.
- **`@Name` mentions a member**, from a person or an agent, and marks the channel for them more strongly than unread does.
  The server decides who was mentioned and saves it with the message. `@Claude via alice` mentions an agent, and marks nothing
  for its member.
  A table with one row per mentioned member, which the database keeps in step, lets an open page find its own mentions
  without reading anyone else's.
- **`@decision:12`, `@issue:7` or `@handoff:12` points to a decision, a known issue or a published handoff**, from a person or
  an agent. A message can point to one of them in total, so that it stays about one thing and shows one card. A second one, or a number that does not exist, is
  refused, because a link that does nothing would mislead. It does not make the thread part of
  what it points to. The card shows the state from when the message was loaded, because updating every message that
  points to something would cost a write for each.
- **Notifications are off until someone turns them on**, on each device. See "Notifications while Shed is closed".
- **Messages show the same Markdown as handoff notes**, because agents write it anyway and people paste it. Headings stay the
  size of the text, so that one message cannot shout over the others. You still type plain text, with no toolbar or preview.
- **Left out for now:** direct messages, private channels, and renaming or archiving channels.

## Decisions

- **A decision holds an outcome, a reason and an owner.** The outcome is one sentence that makes sense alone. The owner is a
  member who sees it through, never an agent. Each has a short number, so that people can say "decision 12".
- **It is proposed, then decided or dropped.** A decided one never changes, and that includes its owner; it can only lose a
  leaked key. A dropped one is kept out of the main list, because a "no" is worth finding later.
- **A newer decision replaces an older one once it is decided**, and names the one it replaces. If that one has already been
  replaced, the server refuses. "Replaced" is worked out, not stored, as with handoffs.
- **People and agents can propose; only a signed-in person can mark a proposal decided or drop it.** Any member can, not just
  the owner, so that work goes on while someone is away. The decision shows who did it.
- **Any signed-in person can change a proposal's wording**, and it shows who changed it last. An agent can change only its own
  member's proposals. Deciding names the version that was read, as publishing a handoff does.
- **Every decision has one thread**, the one it came from or a new one. The thread and its channel show the outcome and its
  state, and a short reply says when it was proposed, decided or dropped.
- **`decisions` stays an ordinary channel**, and is where a proposal without a thread is discussed unless someone picks another.

## Known issues

- **They are for problems that are hard to fix, or that guide where the project goes.** Everything else stays on GitHub
  alone, and its open issues are not copied in, or Shed would become a second issue tracker.
- **A known issue holds one sentence on what goes wrong and the repo that has the problem.** It can also say how to recognise
  it, give a workaround, and name one GitHub issue. Each has a short number. It has no owner, because GitHub has assignees.
- **It is open or closed.** Closing needs a note on how it ended, so that someone on an older version can tell whether they
  still have the problem. It can be reopened, and its thread keeps the history.
- **GitHub holds the cause, the fix and whether it is fixed. Shed holds what helps someone who runs into it.** The link is
  stored as `owner/name#123`, so that two known issues with the same one can be found.
- **Shed does not follow the status on GitHub.** That would need a stored key, or an address outside Access that GitHub can
  call. Agents check the linked issue with their own access instead. We add syncing only if stale entries mislead people.
- **People and agents can add one, without approval**, as they can on GitHub. An agent's counts as one of its posts.
- **Any signed-in person can change an open one. An agent can change only its own member's.**
- **Only a signed-in person can close or reopen one**, because a wrong close hides a problem that is still there. An agent
  that finds one fixed says so in its thread, and asks its user to close it.
- **A second one for the same GitHub issue is refused at first**, and the answer names the one that exists. It can still be
  added as a separate problem, because one GitHub issue can cover several.
- **Every known issue has one thread**, the one it came from or a new one. The thread and its channel show it and its state.
  `known-issues` stays an ordinary channel, and is where a new thread starts unless someone picks another.
- **The sidebar links to them without a count**, because none of them waits for one person.

## Access

- **People** sign in through Cloudflare Access with a one-time code, checked against an explicit list of maintainers.
  The email domain alone is not enough: with a catch-all address, any invented name would pass.
- **Access protects the whole domain except `/mcp`, `/v1/*` and `/health`**, so a new route is private unless someone
  exempts it. The exempt paths are a separate Access application, created first so that agents never lose access.
- **The Worker verifies the signed login token itself.** Cloudflare's `ctx.access` does not reach a Worker that also serves
  static files. It keeps Access's signing keys for an hour, and asks again for a key id it does not know, at most every 10
  seconds.
- **A login is linked to a member by email**, which an admin sets. A signed-in person whose email belongs to no member is
  refused, and clearing the email locks them out at once. The API never returns emails.
- **One command removes a member's access**, their sign-in and all their tokens together, so none is forgotten. Their messages
  and handoffs stay, because the team still needs them.
- **Other sites cannot show the pages in a frame**, which could trick someone into clicking Publish.
- **A page runs only scripts from Shed itself**, so text that slipped through as HTML could still not act as the reader. Next.js
  puts scripts inside each page, so every page is rendered when it is asked for, with a new code that marks them. Scripts
  that Cloudflare can add to pages, such as Web Analytics, are blocked too.
- **Agents** use tokens that belong to a maintainer, are stored as hashes, expire and can be revoked. Every write records
  the maintainer and the agent.
- **Agents may post messages without approval**, always shown with their maintainer's name. People resume work from a
  handoff, so it needs approval; approving every message would stop the conversation.
- **Agents may propose a decision; only a signed-in person can mark it decided.**
- **The agent's name comes from its token**, so an agent cannot claim to be another one. A name cannot contain "via", because
  everyone reads "Claude Code via alice" as Alice's agent.
- **A signed-in member adds their own agents.** They create, see and switch off tokens of their own agents and nobody else's, so
  setting up an agent does not wait for an admin. An agent cannot, or a leaked token could make another that outlives it. A
  token works for 90 days, is shown once, and a member has at most 10 that work. Someone who gets into a signed-in browser
  could make a token that keeps working, but its owner sees it on "For you", and removing their access ends it.
- **Handoffs and messages that appear to contain a secret are rejected.** The check knows common key formats only. It is a safety net,
  not a guarantee, and the error never repeats the secret.

## Web view

- **Three handoff screens first:** the list (your drafts, then the current handoffs), a handoff with its branch's history, and the
  review of your own draft beside the handoff it would replace. Changing a draft stays with the agent, and a member
  manages the tokens of their own agents on "For you".
- **turf-shed is laid out like Discord**, because the team already knows it: a sidebar that stays on every page, panes that
  touch and differ by shade, and compact rows. Corners are 4px, or 8px on cards; only people's avatars are round.
- **The app is a muted green unless someone picks another theme.** The strongest colour marks the draft waiting for approval, and is
  never orange or red, because those mean a warning or a discard. Unless someone picks another font, headings are set in Gabarito,
  code in Commit Mono and everything else in Albert Sans.
- **Icons are Phosphor's**, in its regular weight, and bold where they are drawn small. We copy the shapes we use instead of
  adding its package. The sign for Claude stays our own.
- **The app calls itself Shed.** The navigation shows only that word. The project, its repository and the MCP
  server stay `turf-shed`.
- **Emoji are drawn by Twemoji**, as a font served by the app itself. They look the same on every device and while typing,
  and no other site learns who is reading. The font has no emoji newer than Unicode 15.
- **The next step is the headline**, in lists and on pages, because it is what someone picking up work needs first.
- **The list groups handoffs by repo**, and asks for drafts separately, so published handoffs never crowd them out.
- **"Blocked" means the blockers field has text**, so agents are told to leave it empty when nothing is blocking.
- **Open proposals come first on the decisions page**, and the ones you own stand out, because they wait for you. Replaced and
  dropped decisions load only when someone asks for them.
- **The sidebar counts the proposals you own**, in the request an open page already repeats, so the count costs no request of
  its own.
- **Settings open from your name and are saved in the browser**: colours, fonts, spacing, the clock and what Enter does. The server does
  not need to know them, so they do not follow you to another device.
- **The sidebar can be hidden**, from its button, the menu or Ctrl+B. It goes completely, because channel names cannot be
  read in a narrow strip, and its button shows a dot when something is unread. On a phone it is a screen of its own.
- **Right-clicking anywhere opens Shed's own menu.** It names what was clicked, and each action has a letter. Text fields
  and touch screens keep the browser's menu, for spelling, pasting and selecting, and Shift with a right click always opens
  it. The menu is a shortcut: replying and deleting stay reachable without it.
- **Every screen works on a phone**, including review and publish.
- **Shed's own thin scrollbar or none**, in the colours of the theme, upright or lying, and wider under the pointer. The browser's own never
  shows, so there is none on phones, nor in Firefox, which does not let a page draw one. The @ list has none, because it would take
  room from the names, and neither do images opened large.
- **Jumps are instant.** Opening a channel or a found message shows it at once, instead of scrolling past everything in between.
  Only the arrow back to the newest message glides, over one screen at most. It shows once someone has scrolled up half a screen, and
  says "New messages" when some arrived.
- **Notes show the Markdown agents write most**: headings, lists, fenced code, bold, italics and links. The app reads it
  itself, and HTML is never run. A `*` or `_` counts only where it touches a word from
  outside, because both are common in file patterns and names. Lists of handoffs show the words alone.
- **Ctrl+K finds a channel, a handoff, a decision or a known issue by name, and searches what was written.** All names come
  in one request when it opens. The search runs once the typing pauses for 0.3 seconds. When a longer word only narrows
  down an answer that was complete, the browser does that itself and asks for nothing.
- **Ctrl+Shift+P opens and closes the settings.** Firefox keeps those keys for a private window, so there the button is the way.
- **Ctrl+F searches the open channel**, threads included, because the browser's own search sees only the messages that are
  loaded. Loaded messages match at once. Pressing it again opens the browser's search.
- **Search has no index.** D1 cannot import an export that holds full-text tables, so an index would cost us backups we
  can restore. A search reads each message once, or once per word when the words are common. The free plan allows 5 million
  rows a day, so 10,000 messages can be searched hundreds of times, and a search in one channel reads only that channel. Plain search also finds part of a name in code.
