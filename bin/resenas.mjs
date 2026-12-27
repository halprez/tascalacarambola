#!/usr/bin/env node
// Trae de Google la nota media, el total y las 5 últimas reseñas de 5 estrellas a data/resenas.json.
// Las credenciales viven fuera del proyecto: ~/.config/carambola/{cliente,permiso}.json
import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';

const LOCATION = 'locations/2624726983254116671';
const API = 'https://businessprofilereviews.googleapis.com/v1alpha';
const SCOPE = 'https://www.googleapis.com/auth/business.manage';
const OUTPUT = new URL('../data/resenas.json', import.meta.url);
const CONFIG = process.env.CARAMBOLA_CONFIG ?? `${homedir()}/.config/carambola`;

const { installed: client } = JSON.parse(await readFile(`${CONFIG}/cliente.json`, 'utf8'));

async function requestToken(parameters) {
    const response = await fetch(client.token_uri, {
        method: 'POST',
        body: new URLSearchParams({ client_id: client.client_id, client_secret: client.client_secret, ...parameters })
    });
    const token = await response.json();
    if (!response.ok) throw new Error(`Google no da permiso: ${token.error}`);
    return token;
}

async function authorize() {
    const verifier = randomBytes(32).toString('base64url');
    const state = randomBytes(16).toString('base64url');
    const server = createServer().listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const redirect = `http://127.0.0.1:${server.address().port}`;

    console.log('Abre este enlace con la cuenta de la tasca y acepta:\n');
    console.log(`${client.auth_uri}?${new URLSearchParams({
        client_id: client.client_id, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
        access_type: 'offline', prompt: 'consent', state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256'
    })}\n`);

    const code = await new Promise((resolve, reject) => server.on('request', (request, response) => {
        const answer = new URL(request.url, redirect).searchParams;
        if (answer.get('state') !== state) return response.writeHead(404).end();
        response.end('Listo. Puedes cerrar esta ventana.');
        answer.has('code') ? resolve(answer.get('code')) : reject(new Error(`Permiso denegado: ${answer.get('error')}`));
    })).finally(() => server.close());

    const token = await requestToken({ grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier });
    await writeFile(`${CONFIG}/permiso.json`, JSON.stringify({ refresh_token: token.refresh_token }), { mode: 0o600 });
    return token.access_token;
}

async function accessToken() {
    const saved = await readFile(`${CONFIG}/permiso.json`, 'utf8').catch(() => null);
    if (!saved) return authorize();
    return (await requestToken({ grant_type: 'refresh_token', ...JSON.parse(saved) })).access_token;
}

const headers = { Authorization: `Bearer ${await accessToken()}` };

async function get(path) {
    const response = await fetch(`${API}/${LOCATION}/${path}`, { headers });
    const body = await response.json();
    if (!response.ok) throw new Error(`Google responde ${response.status}: ${body.error?.message}`);
    return body;
}

const [summary, { reviews }] = await Promise.all([get('reviewSummary'), get('reviews?pageSize=50')]);

// Google añade su traducción detrás del texto, o delante con la marca «(Original)»
const original = (comment = '') => comment.split('(Original)').pop().split('(Translated by Google)')[0].trim();

const latest = reviews
    .filter(({ starRating, comment }) => starRating > 4 && original(comment))
    .sort((a, b) => b.createTime.localeCompare(a.createTime))
    .slice(0, 5)
    .map(({ reviewer, createTime, comment }) => ({
        author: reviewer.displayName.split(' ')[0], date: createTime.slice(0, 10), text: original(comment)
    }));
if (!latest.length) throw new Error('Google no devuelve reseñas de 5 estrellas con texto; no se cambia nada.');

const rating = Math.round(summary.averageRating * 10) / 10;
await writeFile(OUTPUT, `${JSON.stringify({ rating, total: summary.reviewCount, reviews: latest }, null, 4)}\n`);
console.log(`${rating} de media, ${summary.reviewCount} reseñas; ${latest.length} en la web.`);
