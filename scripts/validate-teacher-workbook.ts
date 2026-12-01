import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { c05Positions } from '../src/c05';
import { forms, slots } from '../src/model';
import { planPersonalResource, type PersonalPracticeResource } from '../src/operation/data';
import { validateDialogue } from '../src/operation/dialogue';
import { validateTeacherPublication } from '../src/simulation/teacher-publication';
import { validateSimulationIndex, SimulationValidationError } from '../src/simulation/validation';
import { validateIndex } from '../src/teaching';

function read(file: string) { return JSON.parse(readFileSync(file, 'utf8')); }

if (process.argv[2] === '--fields') {
  console.log(JSON.stringify({
    racks: c05Positions.map(({ id }) => id), slots: slots.length,
    forms: forms.map(([id, label]) => ({ id, label })),
  }));
} else {
  try {
    const root = process.argv[2];
    const legacy = validateIndex(read('public/teaching/index.json'));
    const index = validateSimulationIndex(read(join(root, 'index.json')), legacy);
    const manifest = Object.values(index.codes)[0].manifest;
    const teacher = validateTeacherPublication(read(join(root, manifest)), manifest);
    const personal: PersonalPracticeResource = read(join(root, 'personal.json'));
    const plan = planPersonalResource({ layout: 'c05', catalog: [], racks: [] }, personal);
    if (plan.status !== 'ready' || plan.shortfalls.length) throw new Error('個人練習題數與課程設定不一致');
    const dialogue = validateDialogue(read(join(root, 'dialogue.json')));
    if (dialogue.personalSourceVersion !== personal.source.version || dialogue.teacherVersion !== teacher.edition.version) {
      throw new Error('對話與案例的版本不相符');
    }
    const ids = new Set([...teacher.edition.cases, ...personal.source.cases].map(({ id }) => id));
    if (Object.keys(dialogue.cases).some((id) => !ids.has(id))) throw new Error('對話引用了未納入的案例');
    const medicineIds = new Set(teacher.edition.pharmacy.medicines.map(({ id }) => id));
    if (Object.keys(dialogue.teacherBrands).some((id) => !medicineIds.has(id))) throw new Error('商品名引用了未知藥品');
  } catch (error) {
    if (error instanceof SimulationValidationError) {
      console.error(JSON.stringify({ path: error.path, caseId: error.caseId,
        medicineIds: error.medicineIds, reason: error.reason }));
    } else console.error(JSON.stringify({ reason: error instanceof Error ? error.message : '資料驗證失敗' }));
    process.exitCode = 1;
  }
}
