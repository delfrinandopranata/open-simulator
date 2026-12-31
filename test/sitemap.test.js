import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { mappedPages, readMap } from '../src/sitemap.js';

/** Answers from `files`, by address. */
const site = (files) => async (address) => (files[address] ? { status: 200, data: Buffer.from(files[address]) } : { status: 404, data: Buffer.from('') });
const urls = (...all) => `<urlset>${all.map((one) => `<url><loc>${one}</loc></url>`).join('')}</urlset>`;

test('a map is read with its codes, line breaks and CDATA', () => {
  assert.deepEqual(readMap('<urlset><url><loc>\n https://a.example/?x=1&amp;y=2 </loc></url><url><loc><![CDATA[https://a.example/b]]></loc></url></urlset>'), { addresses: ['https://a.example/?x=1&y=2', 'https://a.example/b'], isIndex: false });
  assert.deepEqual(readMap('<!doctype html><title>An app that answers everything</title>'), { addresses: [], isIndex: false });
});

test('the pages of a site come from the maps that it names, also packed ones and maps of maps', async () => {
  const ask = site({
    'https://a.example/robots.txt': 'User-agent: *\nSitemap: https://a.example/all.xml\n',
    'https://a.example/all.xml': '<sitemapindex><sitemap><loc>https://a.example/one.xml.gz</loc></sitemap><sitemap><loc>https://a.example/all.xml</loc></sitemap><sitemap><loc>https://a.example/gone.xml</loc></sitemap></sitemapindex>',
    'https://a.example/one.xml.gz': gzipSync(urls('https://a.example/', 'https://a.example/tea', 'https://other.example/', 'https://a.example/tea')),
  });
  assert.deepEqual(await mappedPages('https://a.example/start', { ask, isLocal: () => false }), ['https://a.example/', 'https://a.example/tea']);
});

test('a site on this computer names the addresses that it will have, and one without a map has no pages', async () => {
  const ask = site({ 'http://localhost:3000/sitemap.xml': urls('https://a.example/tea') });
  assert.deepEqual(await mappedPages('http://localhost:3000/', { ask, isLocal: () => true }), ['http://localhost:3000/tea']);
  assert.deepEqual(await mappedPages('https://b.example/', { ask, isLocal: () => false }), []);
});
