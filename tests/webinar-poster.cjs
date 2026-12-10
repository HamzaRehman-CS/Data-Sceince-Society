'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { WIDTH, HEIGHT, posterInput, generateWebinarPoster } = require('../lib/webinar-poster');

function jpegSize(buffer) {
  assert.equal(buffer[0], 0xff);
  assert.equal(buffer[1], 0xd8);
  for (let i = 2; i < buffer.length - 9;) {
    if (buffer[i] !== 0xff) { i++; continue; }
    const marker = buffer[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return { height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7) };
    i += 2 + buffer.readUInt16BE(i + 2);
  }
  throw new Error('No JPEG frame header found.');
}

const registration = { name: 'Poster Test', registrationId: 'SECRET-ID-123', university: 'Example University', program: 'Data Science', semester: '4', email: 'secret@example.invalid', whatsapp: '03001234567', linkedin: 'https://example.invalid/in/test', photo: 'data:image/jpeg;base64,AAAA' };

test('poster input carries only name, program and university', () => {
  const input = posterInput(registration);
  assert.deepEqual(Object.keys(input).sort(), ['name', 'program', 'university']);
  const serialized = JSON.stringify(input);
  for (const secret of ['SECRET-ID-123', 'secret@example.invalid', '03001234567', 'data:image']) assert.ok(!serialized.includes(secret), secret);
});

test('poster is a valid 1080x1350 JPEG', async () => {
  const jpeg = await generateWebinarPoster(posterInput(registration));
  assert.deepEqual(jpegSize(jpeg), { width: WIDTH, height: HEIGHT });
  assert.equal(WIDTH, 1080);
  assert.equal(HEIGHT, 1350);
});

test('long names, long universities, non-Latin text and emoji do not crash', async () => {
  for (const input of [
    { name: 'Muhammad Abdul Rehman Siddiqui Chaudhry Al-Pakistani ' + 'X'.repeat(80) + ' 🎉 عبدالحنان', program: 'Bachelor of Science in Data Science and Artificial Intelligence with Specialisation', university: 'Pak-Austria Fachhochschule Institute of Applied Sciences and Technology, Haripur, Khyber Pakhtunkhwa, Pakistan — 中文 테스트' },
    { name: '', program: '', university: '' }
  ]) assert.deepEqual(jpegSize(await generateWebinarPoster(input)), { width: WIDTH, height: HEIGHT });
});
