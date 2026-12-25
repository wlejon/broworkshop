// std.js — what the methods and properties of the language and of the page give back: the
// runtime knows their names (runtime.js) but not that. `T` is what an array, a set or a promise
// holds (K and V in a map), `R` what the function returns that is given, `A` the first argument.

import { parseType } from './jsdoc.js';

// A line is a class (or, with a dot after it, what stands on the thing itself), and name=type; the names before one share it.
const TABLE = `
String: length=number at charAt concat normalize padEnd padStart repeat replace replaceAll slice substr substring toLowerCase toLocaleLowerCase toUpperCase toLocaleUpperCase toString trim trimEnd trimStart valueOf=string charCodeAt codePointAt indexOf lastIndexOf localeCompare search=number endsWith includes startsWith isWellFormed=boolean split=string[] match=RegExpMatchArray matchAll=Iterator<RegExpMatchArray>
String.: fromCharCode fromCodePoint raw=string
Number: toExponential toFixed toLocaleString toPrecision toString=string valueOf=number
Number.: isFinite isInteger isNaN isSafeInteger=boolean parseFloat parseInt EPSILON MAX_SAFE_INTEGER MIN_SAFE_INTEGER MAX_VALUE MIN_VALUE NaN NEGATIVE_INFINITY POSITIVE_INFINITY=number
Boolean: toString=string valueOf=boolean
Array: length=number at find findLast pop shift=T concat filter slice splice sort reverse toSorted toReversed toSpliced with fill copyWithin=T[] map=R[] flatMap=E[] flat=any[] join toString toLocaleString=string includes some every=boolean indexOf lastIndexOf findIndex findLastIndex push unshift=number keys=Iterator<number> values=Iterator<T> entries=Iterator<[number,T]> reduce reduceRight=B
Array.: isArray=boolean of=A[] from=F
RegExpMatchArray: index=number input=string groups=any length=number
RegExp: test=boolean exec=RegExpMatchArray source flags toString=string lastIndex=number global ignoreCase multiline sticky unicode dotAll hasIndices=boolean
Map: get=V set=Map<K,V> has delete=boolean size=number keys=Iterator<K> values=Iterator<V> entries=Iterator<[K,V]>
Set: add=Set<T> has delete isSubsetOf isSupersetOf isDisjointFrom=boolean size=number keys values=Iterator<T> entries=Iterator<[T,T]> union intersection difference symmetricDifference=Set<T>
WeakMap: get=V has delete=boolean
WeakSet: has delete=boolean
WeakRef: deref=T
Iterator: next=any map=Iterator<R> filter take drop=Iterator<T> toArray=T[] find=T some every=boolean
Promise: then=P catch finally=Promise<T>
Promise.: all=L allSettled=any[] race any=Promise<any> resolve=Q reject=Promise<any>
Date: getTime getDate getDay getFullYear getHours getMilliseconds getMinutes getMonth getSeconds getTimezoneOffset getUTCDate getUTCDay getUTCFullYear getUTCHours getUTCMinutes getUTCMonth getUTCSeconds valueOf setDate setFullYear setHours setMilliseconds setMinutes setMonth setSeconds setTime=number toDateString toISOString toJSON toLocaleDateString toLocaleString toLocaleTimeString toString toTimeString toUTCString=string
Date.: now parse UTC=number
Error: message name stack=string cause=any
Function: call apply=any bind=Function name=string length=number
Object: hasOwnProperty=boolean toString=string
Object.: keys getOwnPropertyNames=string[] values=any[] entries=[string,any][] assign freeze seal preventExtensions defineProperty=A fromEntries create=any is isFrozen hasOwn=boolean groupBy=any
JSON.: stringify=string
Math.: abs acos acosh asin asinh atan atan2 atanh cbrt ceil clz32 cos cosh exp expm1 floor fround hypot imul log log10 log1p log2 max min pow random round sign sin sinh sqrt tan tanh trunc E LN10 LN2 LOG10E LOG2E PI SQRT1_2 SQRT2=number
Symbol.: for=Symbol iterator asyncIterator=Symbol
Crypto: randomUUID=string
Performance: now timeOrigin=number
TextEncoder: encode=Uint8Array
TextDecoder: decode=string
URL: href origin protocol host hostname port pathname search hash username password toString=string searchParams=URLSearchParams
URL.: createObjectURL=string
URLSearchParams: get=string getAll=string[] has=boolean toString=string
Response: ok=boolean status=number statusText url=string headers=Headers json=Promise<any> text=Promise<string> arrayBuffer=Promise<ArrayBuffer> blob=Promise<Blob>
Headers: get=string has=boolean
Blob: size=number type=string text=Promise<string> arrayBuffer=Promise<ArrayBuffer> slice=Blob
File: name=string lastModified=number
ArrayBuffer: byteLength=number slice=ArrayBuffer
AbortController: signal=AbortSignal
AbortSignal: aborted=boolean
Storage: getItem key=string length=number
EventTarget: dispatchEvent=boolean
Event: type=string target currentTarget=HTMLElement bubbles cancelable defaultPrevented=boolean timeStamp=number
UIEvent: detail=number
MouseEvent: clientX clientY pageX pageY screenX screenY offsetX offsetY movementX movementY button buttons=number altKey ctrlKey metaKey shiftKey=boolean relatedTarget=HTMLElement
PointerEvent: pointerId pressure tiltX tiltY width height=number pointerType=string isPrimary=boolean
WheelEvent: deltaX deltaY deltaZ deltaMode=number
KeyboardEvent: key code=string altKey ctrlKey metaKey shiftKey repeat isComposing=boolean location=number
InputEvent: data inputType=string isComposing=boolean
DragEvent: dataTransfer=DataTransfer
ClipboardEvent: clipboardData=DataTransfer
DataTransfer: getData=string types=string[] files=File[] dropEffect effectAllowed=string
MessageEvent: data=any origin=string
Node: nodeName textContent nodeValue=string nodeType=number parentNode parentElement firstChild lastChild nextSibling previousSibling=HTMLElement childNodes=NodeList ownerDocument=Document isConnected contains hasChildNodes=boolean appendChild insertBefore removeChild replaceChild=A cloneNode=HTMLElement
NodeList: length=number item=HTMLElement
HTMLCollection: length=number item=HTMLElement
Element: id className tagName innerHTML outerHTML slot localName getAttribute=string classList=DOMTokenList attributes=any children=HTMLCollection firstElementChild lastElementChild nextElementSibling previousElementSibling closest querySelector=HTMLElement querySelectorAll=NodeList getBoundingClientRect=DOMRect getClientRects=DOMRect[] matches hasAttribute toggleAttribute=boolean clientWidth clientHeight clientLeft clientTop scrollWidth scrollHeight scrollTop scrollLeft=number shadowRoot attachShadow=ShadowRoot
HTMLElement: style=CSSStyleDeclaration dataset=DOMStringMap offsetWidth offsetHeight offsetLeft offsetTop tabIndex=number offsetParent=HTMLElement hidden draggable isContentEditable=boolean title innerText lang dir=string
HTMLInputElement: value name placeholder type min max step=string checked disabled readOnly=boolean files=File[] valueAsNumber selectionStart selectionEnd=number
HTMLTextAreaElement: value name placeholder=string disabled readOnly=boolean selectionStart selectionEnd rows cols=number
HTMLSelectElement: value name=string selectedIndex=number options=HTMLCollection disabled=boolean
HTMLButtonElement: value name type=string disabled=boolean
HTMLAnchorElement: href target download=string
HTMLImageElement: src alt=string width height naturalWidth naturalHeight=number complete=boolean decode=Promise<any>
HTMLCanvasElement: width height=number toDataURL=string
HTMLMediaElement: src=string currentTime duration volume playbackRate=number paused ended muted loop=boolean play=Promise<any>
DOMTokenList: add remove=any toggle contains replace=boolean length=number value=string
DOMRect: x y width height top right bottom left=number
Document: body head documentElement activeElement getElementById querySelector elementFromPoint=HTMLElement createElement=X createTextNode=Text createDocumentFragment=DocumentFragment createRange=Range querySelectorAll getElementsByClassName getElementsByTagName=NodeList title cookie readyState visibilityState=string fonts=any
DocumentFragment: querySelector firstElementChild=HTMLElement querySelectorAll=NodeList children=HTMLCollection
CanvasRenderingContext2D: canvas=HTMLCanvasElement measureText=TextMetrics getImageData createImageData=ImageData createLinearGradient createRadialGradient createConicGradient=CanvasGradient createPattern=CanvasPattern fillStyle strokeStyle font textAlign textBaseline lineCap lineJoin globalCompositeOperation shadowColor=string lineWidth globalAlpha shadowBlur=number isPointInPath isPointInStroke=boolean
TextMetrics: width actualBoundingBoxAscent actualBoundingBoxDescent actualBoundingBoxLeft actualBoundingBoxRight fontBoundingBoxAscent fontBoundingBoxDescent=number
ImageData: data=Uint8ClampedArray width height=number
Window: innerWidth innerHeight devicePixelRatio=number
`;

const typed = 'length byteLength byteOffset indexOf lastIndexOf findIndex findLastIndex at find findLast reduce push=number buffer=ArrayBuffer join toString=string includes every some=boolean keys values=Iterator<number> entries=Iterator<[number,number]>';

/** Map class → Map member → type tree; statics under 'Class.'. */
export const RETURNS = new Map();
const line = (name, text) => {
    const out = RETURNS.get(name) || new Map();
    let names = [];
    for (const word of text.trim().split(/\s+/)) {
        const at = word.indexOf('=');
        names.push(at < 0 ? word : word.slice(0, at));
        if (at < 0) continue;
        const type = parseType(word.slice(at + 1));
        for (const n of names) out.set(n, type);
        names = [];
    }
    RETURNS.set(name, out);
};
for (const row of TABLE.trim().split('\n')) { const at = row.indexOf(': '); line(row.slice(0, at), row.slice(at + 2)); }
export const TYPED = ['Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float16Array', 'Float32Array', 'Float64Array'];
for (const name of TYPED) line(name, `${typed} slice subarray map filter fill set sort reverse toSorted toReversed with=${name}`);

/** What a class is made from, where the runtime does not say. */
export const BASES = { NodeList: 'Array', HTMLCollection: 'Array', RegExpMatchArray: 'Array', Buffer: 'Uint8Array', TypeError: 'Error', RangeError: 'Error', SyntaxError: 'Error', ReferenceError: 'Error', HTMLDocument: 'Document' };

/** What such a class holds, where it does not say itself. */
export const HOLDS = { NodeList: 'HTMLElement', HTMLCollection: 'HTMLElement', RegExpMatchArray: 'string', String: 'string', Uint8Array: 'number' };
for (const name of TYPED) HOLDS[name] = 'number';

/** What a function is given that is itself given to one of these: 'T' is what is held, 'N' a number, 'S' the thing itself. */
export const GIVES = {
    Array: { map: 'TNS', filter: 'TNS', forEach: 'TNS', find: 'TNS', findLast: 'TNS', findIndex: 'TNS', findLastIndex: 'TNS', some: 'TNS', every: 'TNS', flatMap: 'TNS', sort: 'TT', toSorted: 'TT', reduce: 'BTNS', reduceRight: 'BTNS' },
    Map: { forEach: 'VKS' }, Set: { forEach: 'TTS' }, Promise: { then: 'T', catch: 'E' }, Iterator: { map: 'TN', filter: 'TN', forEach: 'TN', find: 'TN', some: 'TN', every: 'TN' },
};
for (const name of TYPED) GIVES[name] = GIVES.Array;

/** The event a listener gets, by its type; Event where it is not here. */
export const EVENTS = {};
for (const [type, names] of Object.entries({
    MouseEvent: 'mousedown mouseup mousemove mouseenter mouseleave mouseover mouseout', PointerEvent: 'click dblclick auxclick contextmenu pointerdown pointerup pointermove pointerenter pointerleave pointerover pointerout pointercancel gotpointercapture lostpointercapture',
    WheelEvent: 'wheel', KeyboardEvent: 'keydown keyup keypress', InputEvent: 'input beforeinput', FocusEvent: 'focus blur focusin focusout', DragEvent: 'drag dragstart dragend dragenter dragleave dragover drop',
    ClipboardEvent: 'copy cut paste', MessageEvent: 'message', TouchEvent: 'touchstart touchmove touchend touchcancel',
})) for (const n of names.split(' ')) EVENTS[n] = type;

/** The element that document.createElement makes. */
export const TAGS = { a: 'Anchor', button: 'Button', canvas: 'Canvas', img: 'Image', input: 'Input', select: 'Select', textarea: 'TextArea', video: 'Video', audio: 'Audio', form: 'Form', iframe: 'IFrame', option: 'Option', dialog: 'Dialog', details: 'Details', label: 'Label', template: 'Template', style: 'Style', script: 'Script', link: 'Link' };

/** Names that are there in some other places: node, a bundler, a test runner; for files of no bro app. */
export const ELSEWHERE = new Set(('indexedDB IDBKeyRange chrome browser Deno Bun define describe it test expect beforeEach afterEach beforeAll afterAll before after jest vi mocha suite '
    + 'jQuery $ React Vue THREE __dirname __filename module exports webkitRequestAnimationFrame ActiveXObject WebGLRenderingContext WebGL2RenderingContext HTMLPortalElement').split(' '));
/** In a Worker, an audio worklet and a service worker; and what `bronze run` has. */
export const WORKERS = new Set('importScripts postMessage registerProcessor AudioWorkletProcessor AudioWorkletGlobalScope sampleRate currentTime currentFrame clients skipWaiting registration WorkerGlobalScope DedicatedWorkerGlobalScope SharedWorkerGlobalScope ServiceWorkerGlobalScope WorkerNavigator WorkerLocation ExtendableEvent FetchEvent onconnect Bronze'.split(' '));
