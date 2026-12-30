import { writeFile } from 'node:fs/promises';
import { createApp } from '../src/bootstrap';
async function main(){const {app,document}=await createApp();await writeFile('docs/openapi.json',JSON.stringify(document,null,2));await app.close()}main();
