import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyEmbed, parseYouTubeId } from '../../shared/media.js';

test('parses watch, short and youtu.be links', () => {
  assert.equal(parseYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseYouTubeId('https://youtu.be/dQw4w9WgXcQ?t=12'), 'dQw4w9WgXcQ');
  assert.equal(parseYouTubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseYouTubeId('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseYouTubeId('https://www.youtube.com/live/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
});

test('classifies video files, web pages and unsafe urls', () => {
  assert.equal(classifyEmbed('https://cdn.example.com/lesson.mp4').type, 'video');
  assert.equal(classifyEmbed('https://www.desmos.com/calculator').type, 'iframe');
  assert.equal(classifyEmbed('javascript:alert(1)'), null);
  assert.equal(classifyEmbed('data:text/html,hi'), null);
  const youtube = classifyEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=abc');
  assert.equal(youtube.type, 'youtube');
  assert.equal(youtube.src, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  const geochalk = classifyEmbed('https://math.vn-ai.cloud/geochalk/geochalk.html?app=3d');
  assert.equal(geochalk.type, 'geochalk');
});
