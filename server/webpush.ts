import * as lib from 'web-push';
import type * as Types from 'web-push';

// web-push 4 ist ein reines ES-Modul mit benannten Exporten, die Typen beschreiben noch Version 3.
export default lib as unknown as typeof Types;
