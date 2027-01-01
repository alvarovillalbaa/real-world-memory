'use strict';
// Generate a deterministic evidence trace from the same records as /#demo.
const assert=require('node:assert/strict');
const entries=require('../public/examples.js');
const {search}=require('../public/retrieve.js');
const query='adaptador USB blanco';
const last=search(entries,query)[0].entry;
const past=search(entries,query,{asOf:Date.parse('2027-01-22T00:00:00Z')-1})[0].entry;
assert.equal(last.replaces,past.id);
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function row(record,top,title) {
  const words=record.text.split(' ');
  const lines=[''];
  for(const word of words){
    if(lines.at(-1).length+word.length>56)lines.push('');
    lines[lines.length-1]=(lines.at(-1)+' '+word).trim();
  }
  assert.ok(lines.length<=2);
  return `<g transform="translate(24 ${top})">
  <rect width="752" height="128" rx="14" fill="#fffefa" stroke="#cfd3c8"/>
  <text x="20" y="33" fill="#205541" font-size="16" font-weight="bold">${title}  ·  ${record.occurredAt.slice(0,10)}  ·  ${escape(record.place)}</text>
  ${lines.map((s,i)=>`<text x="20" y="${71+i*30}" font-family="Georgia, serif" font-size="23">${escape(s)}</text>`).join('\n  ')}
</g>`;
}
if(process.argv.includes('--svg')){
  console.log(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 372" font-family="system-ui, sans-serif" fill="#172c24" role="img" aria-labelledby="heading">
<title id="heading">Two dated observations of the white USB adapter in the synthetic demo</title>
<rect width="800" height="372" fill="#f6f5ee" rx="18"/>
<text x="28" y="41" font-size="24" font-weight="bold">Real World Memory</text>
<text x="773" y="39" text-anchor="end" font-size="15" fill="#205541">SYNTHETIC EXAMPLE</text>
${row(last,65,'Latest saved note')}
${row(past,207,'Before departure')}
</svg>`);
}else{
  for(const r of [last,past])console.log(r.occurredAt,r.place,r.text);
}
