import { openBrowser, START_URL, snapshot, navigate } from './browser.js';
import { createInterface } from 'node:readline/promises';

const command = process.argv[2] ?? 'help';
async function main(): Promise<void> {
  if (command === 'help') {
    console.log('Команды: setup, login, inspect, explore, run, projects, status, answers');
    console.log('Пройти до модуля включительно: npm start -- --until-course "Адаптивность"');
    return;
  }
  if (command === 'setup') { const { setup } = await import('./setup.js'); await setup(); return; }
  if (command === 'login' || command === 'inspect') {
    const context = await openBrowser(command !== 'login' && !process.argv.includes('--headed'));
    try {
      const page = context.pages()[0] ?? await context.newPage();
      await navigate(page, START_URL);
      if (command === 'login') {
        console.log('Войди в Практикум в открытом Chrome. Затем нажми Enter здесь. Сессия останется только в .local/browser.');
        const terminal = createInterface({ input: process.stdin, output: process.stdout });
        try { await terminal.question('После входа нажми Enter: '); } finally { terminal.close(); }
        await navigate(page, START_URL);
        const { waitCourseNames } = await import('./catalog.js');
        const courses = await waitCourseNames(page, 180000);
        console.log(`Вход подтверждён: найдено модулей — ${courses.length}.`);
      }
      console.log(`Снимок интерфейса: ${await snapshot(page, command)}`);
    } finally { await context.close(); }
    return;
  }
  if (command === 'run') {
    const { run } = await import('./runner.js'); await run(); return;
  }
  if (command === 'explore') {
    const { explore } = await import('./explore.js'); await explore(); return;
  }
  if (command === 'projects') {
    const { projectCommand } = await import('./projects.js'); await projectCommand(process.argv.slice(3)); return;
  }
  if (command === 'status') {
    const { status } = await import('./status.js'); await status(); return;
  }
  if (command === 'answers' && process.argv[3] === 'export') {
    const { exportAnswers } = await import('./store.js'); await exportAnswers(); return;
  }
  throw new Error(`Неизвестная команда: ${command}`);
}
main().catch((error: Error) => { console.error(error.message); process.exitCode = 1; });
