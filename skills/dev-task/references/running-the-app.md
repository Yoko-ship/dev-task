# Running the app for a review

## Find the command

Use the project's documented way to run it. Otherwise look at `package.json` scripts,
`Makefile`, `docker-compose.yml`, `Procfile`, `pyproject.toml`, `manage.py`, `pubspec.yaml`
or the CI workflow. Run servers in the background and wait for the port to answer
instead of sleeping.

## Be sure it is your code

A common false pass is reviewing an old build or another project's server.

- Before starting, check whether the port is already taken. If it is, don't stop a
  process you didn't start; use another port.
- If the app serves a built bundle, rebuild after every change.
- Confirm that something only your change contains is actually on the page.
- A checkout can be far behind what users see. Find the branch that is deployed, fetch it
  and compare (`git rev-list --left-right --count HEAD...origin/<deployed-branch>`). If the
  folder is behind, run the app from a worktree of the deployed branch; otherwise you
  report and fix things that are already fixed. A new worktree usually needs its own
  dependency install.

## Use realistic data

Noise, overflow and wrong numbers appear only with real-looking content. In order of preference:

1. a local copy or seed data the project provides
2. the local interface reading from a safe read-only or staging backend
3. mocked responses shaped like real ones, with long names, missing values, zero,
   negative, very large numbers and an empty list

Never point a local app at a production database it could write to. Check what
the environment file connects to before starting, without printing its secrets. Turn off
background jobs, mailers and bots that would act on real people. State in the report
which kind of data was used.

## Logins

Most products hide their main screens behind a sign-in. Get past it as a real user
would, with an account that exists only for testing. Never switch authentication off or
add a bypass to the product: that tests a different product, and bypasses get shipped.
Don't use the user's own account either.

Take the first that works:

1. **The project's own test or demo sign-in.** Search the README, `.env.example`, tests,
   seeds and auth code for "demo", "seed", "test user", "dev login". It exists more often than expected.
2. **A local account.** Run the app against a local database and register one through the
   normal form, or through the project's own account code if sign-up needs email or SMS.
3. **The user signs in once**, when only Google, SMS or a remote staging site will do. Ask
   them to use a test account, then run this. A window opens; they sign in and close it:
   `node "<skill>/scripts/save-login.mjs" --out <scratch>/state.json <sign-in-url>`
   Google often refuses automated windows, so prefer an email sign-in when there is one.
4. **Mocked session and responses.** Last resort. Say in the report that the real sign-in
   and data were not exercised.

Pass a saved session to the sweep with `--storage-state`, and to your own scripts with
`browser.newContext({ storageState })`. It holds cookies and local storage but not
session storage; if the app keeps its login there, sign in inside the script instead.
Treat the file as a password: scratch folder only, never print it, delete it afterwards.

**Check the access levels the change affects** (guest, member, paid, admin): what each can
see, and that a guest who opens the page directly gets a clear way to sign in and then
lands where they were going. Name any level you had no account for under "Not checked".

## Other kinds of product

- **Mobile app:** use the emulator or simulator if it is set up. A web preview at phone size is weaker evidence, so say so.
- **Desktop or Electron:** run it and take window screenshots. Electron can be driven by Playwright.
- **Chat bot:** use a test bot or call the message handler directly, and read the exact text and buttons a user would get.
- **Command line:** run it with good, bad and missing arguments; read the output and exit code.
- **Not runnable here:** say exactly what is missing. Reading the code doesn't replace the review.
