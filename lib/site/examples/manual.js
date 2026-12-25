// manual.js — the documentation of a program, Larder, which keeps copies of
// folders: a first page, a manual in groups with search, and its changes.

import { call, features, hero, site } from '../index.js';

const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

const PAGES = [
    { slug: '', title: 'First copy', group: 'Begin', description: 'From nothing to a copy that has been read back, in about five minutes.', markdown: `Larder keeps copies of folders in a **store**: a folder on another disk, or on a machine you reach by SSH. Each copy is whole when you look at it, and takes only the room of what changed.

## Make a store

~~~sh
larder init /media/usb/store
~~~

You are asked for a passphrase. Everything in the store is encrypted with a key that this passphrase unlocks.

> [!WARNING] There is no way back without it
> Nobody can open the store if the passphrase is lost. Write it on paper, and keep the paper somewhere other than the disk.

## Take a copy

~~~sh
larder keep ~/documents --in /media/usb/store
~~~

~~~text What it says
2,318 files, 4.1 GB read
4.1 GB new, 3.2 GB after packing
kept as 7f3a in 1m 52s
~~~

The next copy of the same folder reads all of it again and writes only what is new.

## See that it can be read

~~~sh
larder check --read 5%
~~~

This reads a twentieth of the store, chosen at random, and compares every piece with its sum. Do it once now, and [let a timer do it](/docs/timers/) later.

A copy that has never been restored is a hope and no backup. [Bring one file back](/docs/bring-back/) today.` },
    { slug: 'bring-back', title: 'Bringing files back', group: 'Begin', description: 'One file, a folder as it was on a day, or everything onto a new machine.', markdown: `## One file

~~~sh
larder find budget.ods
larder take 7f3a:documents/budget.ods --to .
~~~

\`find\` lists every copy that has a file of that name, with its size and day. \`take\` never writes over a file: if one is there, the new one gets the copy's name at its end.

## A folder as it was

Give a day instead of a copy's name, and you get the last copy at or before it.

~~~sh
larder take @2026-03-01:documents --to ~/old-documents
~~~

## Everything, on a new machine

1. Install Larder and connect the store.
2. Run \`larder list --in /media/usb/store\` and enter the passphrase.
3. Take the newest copy of each folder.
4. Run \`larder check --against ~/documents\`, which compares what is on the disk with the copy.

Owners and permissions come back only when \`take\` is run by an administrator. Otherwise the files are yours, and Larder says how many it could not give to their owner.` },
    { slug: 'stores', title: 'Stores', group: 'Understand', description: 'What is in a store, why copies share their pieces, and what happens when two machines use one.', markdown: `## Pieces and copies

A file is cut into pieces of about 1 MB. The cuts depend on what is in the file and not on where it stands, so that a letter put in at the front moves one cut and not all of them. A piece is stored under the sum of its content; one that is there already is not written again.

A **copy** is a list: names, times, permissions, and the pieces of each file. That is why ten copies of a folder that hardly changes are scarcely larger than one.

| In the store | What it is | If it is lost |
|---|---|---|
| \`key\` | The key, locked by the passphrase | Everything is lost |
| \`pieces/\` | Packed and encrypted content | The files that used them are lost |
| \`copies/\` | One list for each copy | That copy is lost; its pieces stay |
| \`index/\` | Which pack a piece is in | Nothing: \`larder mend\` writes it again |

## Several machines

Machines may share a store. They share pieces too, so the same photographs on two laptops take their room once. Any number may write at the same time. Only [forgetting](/docs/forget/) needs the store to itself, and waits for the others.

## What is not hidden

Whoever holds the store without the passphrase sees no names and no content. They do see how large it is, when it was written to, and roughly how much came each time.` },
    { slug: 'forget', title: 'Forgetting old copies', group: 'Understand', description: 'Rules that thin copies out with age, and how the room comes back.', markdown: `Copies are cheap, but not free. A rule says how many are kept, by age.

~~~toml larder.toml
[keep]
daily = 14
weekly = 8
monthly = 24
~~~

A copy is kept if *any* line wants it. With this rule there are 14 days, 8 weeks and 24 months to go back to, some 44 copies in all, since the newest ones count in every line.

## Look before you do it

~~~sh
larder forget --show
larder forget
~~~

\`--show\` prints what would go and why the others stay, and changes nothing.

## Where the room goes

Forgetting takes a copy's list away. Its pieces may be used by other copies, so they are counted next, and packs that are more than a third empty are written anew. On a slow disk this takes longer than the copy did. \`--no-repack\` leaves it for another day.

> [!NOTE]
> A copy with a name (\`larder keep --name before-the-move\`) is never forgotten by a rule. Take its name away first.` },
    { slug: 'timers', title: 'Copies by timer', group: 'Do', description: 'A copy every evening on Linux, macOS and Windows, and a word when one is missing.', markdown: `Larder has no service of its own that is always there. It uses what your system has.

## Set it

~~~sh
larder timer add ~/documents --at 19:30
~~~

| System | What is made |
|---|---|
| Linux | A systemd timer of your user |
| macOS | A launchd agent |
| Windows | A task in the Task Scheduler |

If the machine sleeps at 19:30, the copy is taken when it wakes.

## The passphrase

A timer cannot type. \`timer add\` puts the passphrase into your system's keyring; \`larder timer remove\` takes it out again. On a machine without a keyring, name a command that prints it:

~~~toml larder.toml
[store]
passphrase-command = "pass show larder"
~~~

## Hear of it when it fails

A backup fails quietly, by not happening. So Larder tells you of silence:

~~~toml larder.toml
[warn]
after = "3 days"
command = "notify-send 'Larder' '{message}'"
~~~

The command runs when the newest copy is older than \`after\`, whatever the reason.` },
    { slug: 'leave-out', title: 'Leaving things out', group: 'Do', description: 'Patterns for what need not be kept, and how to see what they catch.', markdown: `Put a file \`.larderignore\` into a folder. It holds for that folder and all below it.

~~~text .larderignore
# made again by a build
node_modules/
*.o
# but this one is wanted
!keep.o
~~~

- A pattern without a slash is looked for at every depth.
- One that ends in a slash is for folders alone.
- One that begins with \`!\` brings back what an earlier line left out.
- The last line that fits decides.

## See what is caught

~~~sh
larder keep ~/documents --show-left-out
~~~

This lists each thing left out, with the file and line that did it, the largest first. Read it once: what is missing from a backup is found out late.` },
    { slug: 'commands', title: 'Commands', group: 'Look up', description: 'Every command and the number it ends with.', markdown: `| Command | What it does |
|---|---|
| \`init STORE\` | Makes a store |
| \`keep FOLDER\` | Takes a copy |
| \`list\` | Shows the copies, the newest first |
| \`find NAME\` | Finds a file in all copies |
| \`take COPY:PATH\` | Brings files back |
| \`diff COPY COPY\` | Says what changed between two copies |
| \`forget\` | Lets old copies go by the rule |
| \`check\` | Compares the store with its sums |
| \`mend\` | Writes the index anew and names what is lost |
| \`timer\` | Adds, lists and removes timers |

Every command takes \`--in STORE\`, or uses \`LARDER_STORE\`, or the \`path\` in \`larder.toml\`, in this order.

## What it ends with

| Code | Meaning |
|---:|---|
| 0 | Done |
| 1 | Not done; the store is as it was |
| 2 | Done, but some files could not be read, and are named |
| 3 | The store is damaged: run \`larder check\` |
| 4 | Another machine has the store to itself; try again |

A script should take 2 seriously. It is a copy with holes.` },
];

export const manual = (more = {}) => site({
    name: 'Larder', url: 'https://larder.example', description: 'Encrypted copies of your folders, on a disk or a machine of your own.',
    design: { look: 'manual' }, search: true, themeButton: true,
    menu: [['Manual', '/docs/'], ['Changes', '/changes/']],
    collections: {
        docs: { path: '/docs/', title: 'Manual', layout: 'docs', order: 'given', groups: ['Begin', 'Understand', 'Do', 'Look up'], items: PAGES },
        changes: { path: '/changes/', title: 'Changes', description: 'What is new in each version of Larder.', layout: 'article', feed: true, items: [
            { title: 'Larder 2.4: copies while others write', date: '2026-10-06', description: 'Several machines can write to a store at the same time.', markdown: 'Until now the second machine waited for the first. Writers no longer lock the store: each adds packs of its own, and the index takes them in when it is next read.\n\n## Changed\n\n- `forget` waits for writers for ten minutes, and then ends with code 4. It used to wait for ever.\n- `list` shows which machine a copy is from.\n\n## Mended\n\n- `take` set the time of a folder before it wrote the files in it, so that folders came back with the time of the restore.' },
            { title: 'Larder 2.3: warnings about silence', date: '2026-07-14', description: 'You can be told when there has been no copy for some days.', markdown: 'Most lost backups did not fail. They stopped, and nobody saw. [`[warn]`](/docs/timers/#hear-of-it-when-it-fails) runs a command of yours when the newest copy is too old.\n\n## Changed\n\n- `check --read` takes a share, such as `5%`, as well as a size.\n- Packing uses all cores. On the test machine a first copy of 100 GB went from 41 to 17 minutes.' },
            { title: 'Larder 2.2: seeing what is left out', date: '2026-04-02', description: 'A list of what your patterns leave out, and which line did it.', markdown: '`keep --show-left-out` lists what is not in the copy, the largest first, with the file and the line of the pattern. We wrote it after one of us found out that `*.key` had left out three years of slides.\n\n## Mended\n\n- Names that are not valid UTF-8 are kept byte for byte on Linux.' },
        ] },
    },
    pages: { '/': { title: 'Copies you can count on', description: 'Larder keeps encrypted copies of your folders on a disk or a machine of your own, and tells you when one is missing.', sections: [
        hero({ title: 'Copies you can count on', text: 'Larder keeps encrypted copies of your folders on a disk or a machine of your own. There is no account, and nothing to rent.', buttons: [['Take a first copy', '/docs/'], ['See all commands', '/docs/commands/']] }),
        features({ title: 'What it is good at', items: [
            { title: 'Small', icon: icon('M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4'), text: 'What is the same in two copies, or on two machines, is stored once.', url: '/docs/stores/' },
            { title: 'Closed', icon: icon('M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3'), text: 'Names and content are encrypted before they leave your machine.', url: '/docs/stores/#what-is-not-hidden' },
            { title: 'Honest', icon: icon('M4 12l5 5L20 6'), text: 'It checks what it stored, and speaks up when no copy was taken for days.', url: '/docs/timers/' },
        ] }),
        call({ title: 'Five minutes to the first copy', text: 'You need a disk that is not always plugged in.', buttons: [['Read how', '/docs/']] }),
    ] } },
    footer: { last: 'Larder is free software under the GPL, version 3.' },
    ...more,
});
