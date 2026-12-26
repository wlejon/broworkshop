// samples.js — messages to try it with: [subject, body].

export const SAMPLES = [
    ['Charged twice', 'We were billed twice for the March invoice (INV-20931). Please refund the duplicate today. If this keeps happening we will move to another provider.'],
    ['API down', 'Every request to /v2/orders has returned 503 since 09:40 UTC. Our checkout is completely blocked and we are losing sales every minute. Please escalate now.'],
    ['Expanding to 600 seats', 'We are rolling the product out to three more offices next quarter, roughly 600 seats in total. Can someone send a quote with volume pricing and annual billing?'],
    ['Logins I did not make', 'I got alerts for logins from two countries I have never been to, and my API keys were regenerated overnight. I did not do this. Please lock the account.'],
    ['Nice work', 'Just wanted to say the new dashboard is great and the export is much faster. Thanks to the team!'],
    ['Question', 'Hi, something looks off with my account since last week. Can someone take a look when you get a chance?'],
    ['', 'The mobile app crashes on launch after the latest update.'],
    ['', 'Can I get a quote for 120 seats on the annual plan?'],
    ['', 'Someone changed my password and I cannot log in anymore.'],
    ['', 'Where can I download last year\'s invoices for our accountant?'],
    ['', 'Our webhook deliveries have been failing with timeouts for two hours and orders are piling up. This is blocking our whole fulfilment pipeline, please look at it urgently.'],
    ['', 'I was charged after I cancelled my subscription last month. I want that money back, and honestly I am done with this service if it is not fixed this week.'],
    ['', 'There were three failed login attempts from an unknown device, then a successful one. I did not recognise any of them. Should I be worried about my data?'],
    ['', 'The CSV export drops every row after 10,000. We rely on it for monthly reporting.'],
    ['', 'Just checking whether the price increase announced in the newsletter applies to existing customers.'],
].map(([subject, body]) => ({ subject, body }));
