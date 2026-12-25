// files.js — decks read from files and written to them, by their ending. A .deck
// is the deck itself as JSON, with its pictures in it, and keeps everything;
// PowerPoint and OpenDocument files go through office.js.

import { checkDeck, parseDeck, writeDeck } from '/lib/deck/index.js';
import { fromOffice, toOffice } from './office.js';

const fs = require('fs').promises, path = require('path');

export const OPENS = 'Slides|deck;pptx;pptm;ppsx;potx;ppt;odp';
export const SAVES = 'Slides|deck';
const PICTURES = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', bmp: 'bmp', avif: 'avif', svg: 'svg+xml' };

export const extOf = (file) => path.extname(file || '').slice(1).toLowerCase();
export const nameOf = (file) => path.basename(file);
export const isPicture = (file) => extOf(file) in PICTURES;

export const dataURL = (bytes, type) => `data:image/${PICTURES[type] || type};base64,${Buffer.from(bytes).toString('base64')}`;

/** The size of a picture in px, or null when it does not say. */
export function sizeOfPicture(bytes) {
    try { return bro.image.probeDimensions(bytes); } catch { return null; }
}

/** `{ deck, lost }`: what is in the file, and in words what could not be taken from it. */
export async function readFile(file) {
    if (extOf(file) === 'deck') return { deck: parseDeck(await fs.readFile(file, 'utf8')), lost: [] };
    const { deck, lost } = fromOffice(bro.slides.read(file)), wrong = checkDeck(deck);
    if (wrong) throw new Error(wrong);
    return { deck, lost };
}

/** Write a deck. Gives what the format could not keep, in words. */
export async function writeFile(file, deck) {
    const type = extOf(file);
    if (type === 'deck') {
        await fs.writeFile(file, writeDeck(deck));
        return [];
    }
    if (type !== 'pptx' && type !== 'odp') throw new Error(`.${type} is not written here`);
    const { slides, options, lost } = toOffice(deck);
    await fs.writeFile(file, bro.slides.toBytes(slides, type === 'odp' ? { ...options, format: 'odp' } : options));
    return lost;
}
