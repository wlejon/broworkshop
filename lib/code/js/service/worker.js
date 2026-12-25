// worker.js — server.js in a Worker of its own. connect.js starts it and sends first what the page
// knows of itself: { begin: { realm, builtins, program, folder } }; then come the messages of the protocol, and { files }.

import { describe } from './runtime.js';
import { Server } from './server.js';

let server = null;

self.onmessage = ({ data }) => {
    if (data.begin) {
        const { realm, builtins, program, folder, files } = data.begin;
        server = new Server({
            send: (message) => self.postMessage({ message }), realms: [realm, describe()], builtins, docs: { program, folder },
            wantFiles: files ? () => self.postMessage({ want: 'files' }) : null,
        });
    } else if (data.files) server.setFiles(data.files);
    else if (data.message) server.receive(data.message);
};
