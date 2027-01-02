// Oslovení v 5. pádě (src/lib/quotes/salutation.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, modules = {}) {
  const source = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = { exports: {}, require: (m) => modules[m] ?? {} };
  vm.runInNewContext(source, context);
  return context.exports;
}

const { surnameVocative, correctSalutation } = load('src/lib/quotes/salutation.ts', { './reviews': load('src/lib/quotes/reviews.ts') });

test('5. pád mužských příjmení', () => {
  const cases = {
    Ďurovec: 'Ďurovče', Němec: 'Němče', Švec: 'Ševče', Bachura: 'Bachuro', Jiřička: 'Jiřičko', Burda: 'Burdo',
    Kleník: 'Kleníku', Blažek: 'Blažku', Horinek: 'Horinku', Vlček: 'Vlčku', Vaněk: 'Vaňku', Daněk: 'Daňku', Luděk: 'Luďku', Vítěk: 'Víťku', Člověk: 'Člověku', Bek: 'Beku', Vích: 'Víchu', Novák: 'Nováku',
    Pekný: 'Pekný', Krejčí: 'Krejčí', Janů: 'Janů', Pitro: 'Pitro', Mareš: 'Mareši', Kolář: 'Koláři', Kříž: 'Kříži',
    Šulc: 'Šulci', Král: 'Králi', Havel: 'Havle', Doležal: 'Doležale', Beran: 'Berane', Binder: 'Bindere', Petr: 'Petře',
    novák: 'Nováku', DVOŘÁK: 'Dvořáku',
  };
  for (const [name, expected] of Object.entries(cases)) assert.equal(surnameVocative(name), expected);
});

test('návrh AI se opraví podle zapsaného jména', () => {
  const cases = [
    ['Marek Ďurovec', 'Dobrý den, pane Ďurovci,', 'Dobrý den, pane Ďurovče,'],
    ['Martin Bachura', 'Dobrý den, pane Bachuře,', 'Dobrý den, pane Bachuro,'],
    ['Horinek', 'Dobrý den, pane Horínku,', 'Dobrý den, pane Horinku,'],
    ['Novák Jan', 'Dobrý den, pane Nováku,', 'Dobrý den, pane Nováku,'],
    ['Petr Švec', 'Dobrý den, pane Ševče,', 'Dobrý den, pane Ševče,'],
    ['kristyna marinakova', 'Dobrý den, paní Marináková,', 'Dobrý den, paní Marinakova,'],
    ['Jana Dlasková', 'Dobrý den, paní Dlasková,', 'Dobrý den, paní Dlasková,'],
    ['Ing. Markéta Zubalíková', 'Dobrý den, paní inženýrko,', 'Dobrý den, paní inženýrko,'],
    ['Ufe', 'Dobrý den,', 'Dobrý den,'],
    ['Jan Novák', 'Dobrý den, pane Svobodo,', 'Dobrý den,'],
    ['Jan Novák', 'Ahoj', null],
  ];
  for (const [name, suggested, expected] of cases) assert.equal(correctSalutation(name, suggested), expected, name);
});
