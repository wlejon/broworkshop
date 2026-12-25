// lib/diagram/demo/examples.js — one of each kind, as text: Mermaid, DOT, plain
// lines, or a spec as JSON.

const json = (spec) => JSON.stringify(spec, null, 2);

export const EXAMPLES = {
    'An order (lines)': `title: What happens to an order
cart -> check: submit
check -> stock: valid
check --> cart: something is missing
stock -> pay: in stock
stock --> wait: sold out
wait --> stock: again tomorrow
pay -> pack
pack -> ship
pay --> cart: refused
ship -> done
cart: Shopping cart
check: Check the address
stock: Is it in stock?
wait: Waiting list
pay: Take the payment
pack: Pack the parcel
ship: Hand to the courier
done: Delivered`,

    'A service (groups)': json({
        type: 'flow', title: 'Where a request goes', direction: 'right',
        groups: [
            { id: 'edge', label: 'Edge', nodes: [{ id: 'cdn', label: 'CDN' }, { id: 'waf', label: 'Firewall', shape: 'hexagon', tone: 'red' }] },
            { id: 'cluster', label: 'Cluster', nodes: [{ id: 'gate', label: 'Gateway', tone: 'blue' }, { id: 'users', label: 'Accounts' }, { id: 'orders', label: 'Orders' }, { id: 'mail', label: 'Mailer' }], groups: [{ id: 'data', label: 'Storage', nodes: [{ id: 'pg', label: 'Postgres', shape: 'cylinder', tone: 'green' }, { id: 'redis', label: 'Cache', shape: 'cylinder', tone: 'amber' }] }] },
        ],
        nodes: [{ id: 'browser', label: 'Browser', shape: 'person' }, { id: 'smtp', label: 'Mail provider', shape: 'slant' }],
        edges: ['browser -> cdn: https', 'cdn -> waf', 'waf -> gate', 'gate -> users', 'gate -> orders', 'users -> pg', 'orders -> pg: write', 'orders -> redis: read', 'users -> redis', 'orders ..> mail: event', 'mail -> smtp'],
    }),

    'A door (states, Mermaid)': `stateDiagram-v2
    [*] --> Closed
    Closed --> Open : push
    Open --> Closed : let go
    Closed --> Locked : turn the key
    Locked --> Closed : turn it back
    state "Alarm" as Alarm {
        [*] --> Beeping
        Beeping --> Siren : 30 s
        Siren --> Siren : still open
    }
    Locked --> Alarm : forced
    Alarm --> Closed : code entered
    note right of Locked : The bolt is out`,

    'Signing in (sequence)': json({
        type: 'sequence', numbers: true, participants: [{ id: 'user', label: 'Person', shape: 'person' }, { id: 'app', label: 'App' }, { id: 'auth', label: 'Sign-in' }, { id: 'db', label: 'Accounts', shape: 'cylinder' }],
        steps: ['user -> app: open', { from: 'app', to: 'auth', label: 'who is this?', activate: true }, { from: 'auth', to: 'db', label: 'look up', activate: true }, { from: 'db', to: 'auth', label: 'account', line: 'dashed', deactivate: true },
            { alt: [{ label: 'password is right', steps: ['auth -> auth: make a token', { from: 'auth', to: 'app', label: 'token', line: 'dashed', deactivate: true }, 'app --> user: welcome'] }, { label: 'it is not', steps: [{ from: 'auth', to: 'app', label: 'refused', line: 'dashed', head: 'cross' }, 'app --> user: try again'] }] },
            { note: 'The token lasts a day.', over: ['app', 'auth'] }],
    }),

    'A shop (entities, Mermaid)': `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE : has
    PRODUCT ||--o{ LINE : "is in"
    CUSTOMER ||--o{ ADDRESS : "lives at"
    ORDER }o--|| ADDRESS : "goes to"
    CUSTOMER {
        int id PK
        text name
        text email UK
    }
    ORDER {
        int id PK
        int customer FK
        date placed
    }
    LINE {
        int order FK
        int product FK
        int count
    }
    PRODUCT {
        int id PK
        text name
        money price
    }
    ADDRESS {
        int id PK
        text street
        text city
    }`,

    'Who does what (lanes)': json({
        type: 'lanes', title: 'A leave request', lanes: [{ id: 'Employee', nodes: [{ id: 'ask', label: 'Fill in the form' }, { id: 'fix', label: 'Change the dates' }, { id: 'go', label: 'Go', shape: 'pill' }] }, { id: 'Manager', nodes: [{ id: 'read', label: 'Read it' }, { id: 'ok', label: 'Cover found?', shape: 'diamond' }] }, { id: 'Office', nodes: [{ id: 'book', label: 'Book the days' }, { id: 'pay', label: 'Tell payroll' }] }],
        edges: ['ask -> read -> ok', 'ok -> book: yes', 'ok -> fix: no', 'fix -> read', 'book -> pay', 'book -> go'],
    }),

    'Bread (mind map, Mermaid)': `mindmap
  root((Bread))
    Flour
      Wheat
      Rye
      Spelt
    Water
      Warm
      How much
    Leaven
      Yeast
      Sourdough
        Feed it daily
    Salt
    Oven
      Steam
      Stone`,

    'Languages (tree)': json({ type: 'tree', root: 'Indo-European\n  Germanic\n    English\n    German\n    Swedish\n  Romance\n    French\n    Spanish\n    Romanian\n  Slavic\n    Polish\n    Czech\n  Indo-Iranian\n    Hindi\n    Persian' }),

    'A build (DOT)': `digraph build {
  rankdir=LR; node [shape=box, style="rounded,filled", fillcolor="#e3edfd"];
  "main.c" -> "main.o"; "util.c" -> "util.o"; "util.h" -> { "main.o"; "util.o" }
  { "main.o"; "util.o" } -> app [label=link];
  app [shape=ellipse, fillcolor="#dff3e6"];
  subgraph cluster_src { label=Sources; "main.c"; "util.c"; "util.h" }
}`,

    'Friends (network)': json({ type: 'network', nodes: [{ id: 'Ada', tone: 'blue' }, { id: 'Ken', tone: 'green' }], edges: ['Ada -- Ben', 'Ada -- Cleo', 'Ben -- Cleo', 'Cleo -- Dan', 'Dan -- Eve', 'Eve -- Finn', 'Finn -- Dan', 'Eve -- Gus', 'Gus -- Hana', 'Hana -- Ida', 'Ida -- Gus', 'Ida -- Jon', 'Jon -- Ken', 'Ken -- Lea', 'Ken -- Mio', 'Lea -- Mio', 'Ada -- Ken'] }),

    'Space (timeline)': json({ type: 'timeline', title: 'To the Moon', events: [{ at: '1957-10-04', label: 'Sputnik 1' }, { at: '1961-04-12', label: 'Gagarin', detail: 'The first person in space' }, { at: '1965-03-18', label: 'Leonov walks outside' }, { at: '1968-12-24', label: 'Apollo 8', detail: 'Round the Moon' }, { at: '1969-07-20', label: 'Apollo 11', detail: 'On the Moon' }], spans: [{ from: '1958-10-07', to: '1963-06-12', label: 'Mercury' }, { from: '1961-12-07', to: '1966-11-15', label: 'Gemini' }, { from: '1961-05-25', to: '1972-12-19', label: 'Apollo' }] }),

    'A kitchen (tasks, Mermaid)': `gantt
    title A new kitchen
    dateFormat YYYY-MM-DD
    section Plan
    Measure         :done, m, 2024-03-04, 2d
    Draw it         :done, d, after m, 5d
    Order           :crit, o, after d, 10d
    section Build
    Take out the old :t, 2024-03-18, 3d
    Pipes and wires  :p, after t, 4d
    Fit cupboards    :f, after o p, 5d
    Done             :milestone, after f, 0d`,
};
