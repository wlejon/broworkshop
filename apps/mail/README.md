# Mail

Your mail, as conversations, with seven days of your calendar beside it. It speaks to your own provider (IMAP, SMTP, CalDAV) and to nobody else.

- **Nothing is sent until you click Send**, or give it a time with Send later. Reply, Forward and the answers to an invitation open as a mail you can read and change first. Enter in a field sends nothing, and no rule does.
- **Search** goes through all your mail, also without the server. A word is found by its beginning; `"a phrase"`, `from:`, `to:`, `subject:`, `file:` and `-without` narrow it.
- The list says how each conversation goes on, whether files came with it (the clip), and the folder how many are unread.
- **Attachments** open beside the mail: PDF, Word, Excel and PowerPoint files and their open kin, pictures, text and mail.
- **Rules** move, star or mark as read what arrives in the inbox, while Mail is open. Mail that was there before is left alone unless you click Use now.
- Mail is shown as text. Nothing in it runs and no pictures are fetched, so a sender does not learn that you read it.
- **Archive** and **Delete** move a conversation to the folder for that. Nothing is deleted for good.
- An invitation has **Accept**, **Maybe** and **Decline**. Once the answer is sent, your calendar follows it. **Add to calendar** does that without an answer.
- New mail appears by itself while its folder is shown.

Run it with `bro apps/mail`.

## Accounts

Signing in takes the address and the password. The servers are those the address's domain names in the DNS, or those of the provider that takes its mail, or else guessed; **Servers** shows them to change (`host` or `host:port`). Many providers want an app password here; one that only allows signing in through its web page cannot be used.

The address and the servers are remembered on this machine. **The password is not**: it is kept in memory only, and Mail asks for it at each start.

Every connection is encrypted, from its start or by STARTTLS (ports 143, 587 and 25), and is given up when that fails. Only a server on this same machine is spoken to without. Where the server knows SCRAM, the password itself is not sent.

## Sending later

The mail waits on this machine, under **Waiting to be sent**, where it can be stopped, changed, deleted or sent at once. It goes at its time if Mail is open and the account signed in, up to ten minutes late. Otherwise it stays there and says so: Mail never sends something overdue, refused or possibly sent already without your click.

## What is kept on this machine

`mail.db`, in the app's own data folder, has the text of your mail (not of junk, deleted mail and drafts), the names of attachments, and the mail that waits or is being written, with its attachments: a letter half written when Mail ends is there again after signing in. It is not encrypted. It is filled while Mail is open, the newest mail first, at most 200,000 characters of each message. **Mail kept here** reads and searches it before you sign in. Remove account deletes what is kept of that account.

It needs an SQLite with FTS5. Without that, the search asks the server about the folder shown.

## The calendar

It appears once an account with a calendar address is signed in. New events, and invitations you add or accept, go into the first calendar that may be written to, without the people invited: some calendar servers write to those by themselves. An event the calendar already has with its people is left as it is, for the same reason.

## For an agent

```bash
BRO_CONTROL=mail bro apps/mail &
bro-ctl -s mail eval 'mail.help()'
bro-ctl -s mail eval 'mail.search("harbour from:bob")'
```

`mail.help()` lists the calls: `accounts`, `list`, `search`, `read`, `thread`, `attachment` (its words) and `draft`. They read, and mark nothing as read. `draft` opens a mail on the screen that says an agent prepared it; the user sends it or does not. What takes longer than a few seconds answers `{ job, state }`; `job(id)` asks again.

## How it works

| File | What it does |
|---|---|
| `account.js` | One account: folders, conversations, messages, sending, events. One IMAP connection, used for one thing at a time, which waits for new mail in between |
| `store.js` | What is kept, in SQLite: messages, the index of their words (FTS5), which belong to one conversation, the mail that waits |
| `fill.js` | Reads into the store what it does not have, twenty messages at a time between other requests |
| `outbox.js` | Sends what waits, at its time or when told to |
| `rules.js` | Which mail a rule fits, and what is done with it |
| `settings.js` | The accounts and rules remembered, and the servers of an address |
| `ui/compose.js` | The mail being written; its Send button and `outbox.js` are the only callers of `Account.send` |
| `words.js`, `ui/preview.js` | What kind an attachment is and its words; attachments shown |
| `agent.js` | The calls for an agent |
| `ui/thread.js`, `ui/list.js`, `ui/panels.js`, `ui/week.js`, `ui/accounts.js` | A conversation, the folders and lists, waiting mail and rules, the calendar, signing in |
| `main.js`, `format.js` | The page, and how names, times and errors are shown |

A folder opens from what is kept of it, and the server is asked after. The list has the newest 150 messages of a folder, 150 more with each click on **Older mail**, joined with the newest 150 sent and with whatever else is kept of the same conversations, from any folder and however old. A lost connection is tried again after half a minute, but never with a password that was refused.

If the connection breaks off while a mail is being sent, Mail cannot know whether it went, and says so.

The protocols are bro's `mail` and `calendar` modules.

## Tests

`bash scripts/validate.sh --tests apps/mail`, from the root of broworkshop. `test_page.js` runs the page against servers of its own on 127.0.0.1 (`tests/servers.js`): signing in, reading, answering, invitations, the calendar, attachments, rules, sending later, the search, reading without the server, an agent's calls, and that nothing is sent before the click. It removes the account it made, also when it fails, and no other. `test_speed.js` opens a folder of 50,000 kept messages, made up in memory, and wants each step under a second.
