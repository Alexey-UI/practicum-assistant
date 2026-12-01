import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, type Browser } from 'playwright';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { catalog, waitCourseNames } from '../src/catalog.js';
import { START_URL } from '../src/browser.js';
import { atomicJson } from '../src/store.js';

let browser: Browser;
before(async () => { browser = await chromium.launch({ channel: 'chrome', headless: true }); });
after(async () => { await browser?.close(); });

for (const layout of ['legacy', 'overlay']) test(`Каталог ${layout}: модули, темы и реальные отметки; вебинары исключены`, { timeout: 60000 }, async () => {
  const original = process.cwd(); const dir = await mkdtemp(path.join(tmpdir(), 'practicum-catalog-'));
  const page = await browser.newPage();
  page.on('pageerror', error => console.error('Catalog fixture:', error.message));
  try {
    process.chdir(dir);
    const names = ['Введение', 'HTML, CSS, JavaScript: вводный модуль', 'Вебинары с экспертами из Яндекса'];
    const cards = names.map((name, index) => layout === 'overlay'
      ? `<section><button data-test-id="course-card-open" aria-label="${name}" onclick="openCourse(${index})"></button><h2>${name}</h2></section>`
      : `<button onclick="openCourse(${index})"><h2>${name}</h2></button>`).join('');
    await page.route('https://practicum.yandex.ru/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<main><h1>Программа курса</h1>${cards}<button>Посторонняя кнопка</button></main><div id="modal"></div><script>
      const modal=document.getElementById('modal');
      function closeModal(){modal.innerHTML=''}
      function shell(content){modal.innerHTML='<div class="modal-content">'+content+'<button class="modal-content__close" onclick="closeModal()">Закрыть</button></div>'}
      function openCourse(i){if(i===2)throw new Error('Вебинары не должны открываться');if(i===0){shell('<h1>Введение</h1><a class="course-navigation-lesson course-navigation-lesson_status_solved" href="/trainer/ap-frontend-st/lesson/intro/"><h3>1.Вступление</h3></a>')}else{shell('<a class="course-navigation-topic"><h3 onclick="openLessons()">1.Тема</h3></a>')}}
      function openLessons(){shell('<h1>Тема</h1><button onclick="openCourse(1)">Курс</button><a class="course-navigation-lesson" href="/learn/ap-frontend-st/courses/course/lessons/next/"><h3>1.Урок</h3></a>')}
      </script>` }));
    const rows = await catalog(page);
    assert.deepEqual(rows.map(row => ({course:row.course,solved:row.solved})), [{course:names[0],solved:true},{course:names[1],solved:false}]);
    assert.equal(JSON.parse(await readFile('.local/catalog-index.json','utf8')).complete,true);
    const filtered = await catalog(page, ' html, css, JAVASCRIPT ');
    assert.equal(filtered.length,1);
    assert.equal(filtered[0].course,names[1]);
  } finally { process.chdir(original); await page.close(); await rm(dir,{recursive:true,force:true}); }
});

test('Карточки после заголовка ожидаются, пустая программа и вход дают разные ошибки', { timeout: 60000 }, async () => {
  const original = process.cwd(); const dir = await mkdtemp(path.join(tmpdir(),'practicum-catalog-ready-'));
  const page = await browser.newPage();
  try {
    process.chdir(dir);
    await page.route('**/*', route => route.fulfill({contentType:'text/html; charset=utf-8',body:'<main><h1>Программа курса</h1></main>'}));
    await page.goto(START_URL);
    await page.evaluate(() => { setTimeout(() => document.querySelector('main')!.insertAdjacentHTML('beforeend','<button data-test-id="course-card-open" aria-label="Введение"></button>'),750); });
    assert.deepEqual(await waitCourseNames(page,5000),['Введение']);
    await atomicJson('.local/catalog.json',[{preserve:'original'}]);
    await page.goto(START_URL);
    await assert.rejects(waitCourseNames(page,30),/Список модулей не загрузился/);
    assert.deepEqual(JSON.parse(await readFile('.local/catalog.json','utf8')),[{preserve:'original'}]);
    await page.goto('https://passport.yandex.ru/pwl-yandex/auth/add');
    await assert.rejects(waitCourseNames(page,1000),/Сессия Практикума истекла/);
  } finally { process.chdir(original); await page.close(); await rm(dir,{recursive:true,force:true}); }
});
