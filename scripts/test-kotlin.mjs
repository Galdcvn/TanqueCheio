#!/usr/bin/env node
/**
 * Roda os testes Kotlin do modulo local sem depender do Gradle Test Executor.
 *
 * Por que existe: nesta maquina o `PATH` tem entradas com espaco
 * ("C:\Program Files\Android\..."). O Gradle monta a linha de comando do test
 * executor colando o PATH em -Djava.library.path sem aspas, e o JVM le
 * "Files\Android\Android" como nome de classe:
 *
 *   Process 'Gradle Test Executor 15' finished with non-zero exit value 1
 *   Caused by: java.lang.ClassNotFoundException: Files\Android\Android
 *
 * Nao e bug do codigo nem do Gradle: e o ambiente. Compilamos com o Gradle
 * (`:TanqueTracking:compileDebugKotlin` e `compileDebugUnitTestKotlin`, que
 * rodam bem) e executamos o JUnit direto, com o classpath montado aqui.
 *
 * Uso: node scripts/test-kotlin.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const CLASSES = join(ROOT, 'modules/tanque-tracking/android/build/tmp/kotlin-classes');
const CACHE = join(homedir(), '.gradle/caches/modules-2/files-2.1');

/** Procura o jar mais recente cujo nome casa com o padrão. */
function newestJar(pattern, ...roots) {
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 6 || !existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (pattern.test(entry.name)) found.push(full);
    }
  };
  roots.forEach((r) => walk(r, 0));
  return found.sort().pop();
}

function androidJar() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
    || join(homedir(), 'AppData/Local/Android/Sdk');
  const platforms = join(sdk, 'platforms');
  if (!existsSync(platforms)) throw new Error(`SDK Android nao encontrado em ${sdk}`);
  const versions = readdirSync(platforms).sort().reverse();
  for (const v of versions) {
    const jar = join(platforms, v, 'android.jar');
    if (existsSync(jar)) return jar;
  }
  throw new Error('android.jar nao encontrado');
}

function testClasses() {
  const dir = join(CLASSES, 'debugUnitTest/expo/modules/tanquetracking');
  if (!existsSync(dir)) throw new Error('Testes nao compilados. Rode o Gradle antes.');
  return readdirSync(dir)
    .filter((f) => f.endsWith('Test.class'))
    .map((f) => `expo.modules.tanquetracking.${f.replace(/\.class$/, '')}`);
}

const junit = newestJar(/^junit-4\..*\.jar$/, CACHE);
const hamcrest = newestJar(/^hamcrest-core-.*\.jar$/, CACHE);
const kotlin = newestJar(/^kotlin-stdlib-2\..*\.jar$/, CACHE);
for (const [name, jar] of Object.entries({ junit, hamcrest, kotlin })) {
  if (!jar) throw new Error(`jar ${name} nao encontrado em ${CACHE}`);
}

const java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, 'bin/java.exe')
  : 'java';
const classpath = [
  join(CLASSES, 'debugUnitTest'),
  join(CLASSES, 'debug'),
  junit,
  hamcrest,
  kotlin,
  androidJar(),
].join(';');

const classes = testClasses();
if (classes.length === 0) throw new Error('Nenhuma classe de teste encontrada');

console.log(`Executando ${classes.length} classe(s) de teste...`);
try {
  const out = execFileSync(java, ['-cp', classpath, 'org.junit.runner.JUnitCore', ...classes], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  console.log(out.trim());
} catch (err) {
  // O JUnit sai com codigo != 0 quando ha falha; o texto ainda traz o relatorio.
  console.log((err.stdout ?? '').trim());
  console.log((err.stderr ?? '').trim());
  process.exit(err.status ?? 1);
}
