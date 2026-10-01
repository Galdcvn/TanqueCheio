#!/usr/bin/env node
/**
 * Gradle cross-platform: roda o wrapper certo dentro de android/.
 *
 * Por que existe: o script `build:kotlin` usava `cd android && gradlew ...`,
 * que so funciona em shell Unix. No Windows nao existe `gradlew` sem extensao,
 * e o Node precisa de `shell: true` para executar `.bat`. Mesma razao que
 * test-kotlin.mjs contorna o PATH com espaco.
 *
 * Uso: node scripts/gradle.mjs <task...>
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ANDROID = join(ROOT, 'android');

const tasks = process.argv.slice(2);
if (tasks.length === 0) throw new Error('Informe ao menos uma task do Gradle');

if (!existsSync(ANDROID)) {
  throw new Error(
    'android/ nao existe. A pasta e gerada: rode `npx expo prebuild --platform android`.'
  );
}

// Task do Gradle nunca tem espaco, entao nenhuma variante de quoting do cmd
// precisa entrar no caminho. Se um dia precisar, o erro abaixo diz o porque em
// vez de o cmd comecar a cortar o caminho em `Program Files`.
const invalida = tasks.find((t) => /\s/.test(t));
if (invalida) throw new Error(`Task com espaco nao suportada: "${invalida}"`);

// Wrapper pelo nome relativo, com `android/` como cwd: o caminho fica sem
// espaco e nao precisa de aspas. `shell: true` e obrigatorio no Windows, onde
// o Node recusa executar `.bat` direto (CVE-2024-27980).
const wrapper = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';

execFileSync(wrapper, tasks, { cwd: ANDROID, stdio: 'inherit', shell: true });