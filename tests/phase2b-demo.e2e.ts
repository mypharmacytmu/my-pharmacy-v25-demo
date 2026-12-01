import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { select3DSlot } from './shelf-interaction';
import { formLabel } from '../src/model';
import type { TeacherPublication } from '../src/simulation/teacher-publication';

const warning = '尚未經教師臨床審核，不可作為實際用藥建議';
const submit = (page: Page) => page.getByRole('button', { name: '提交答案', exact: true }).click();

async function openDemo(page: Page, path = './') {
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    const lines: string[] = [];
    Object.assign(window, { demoPngLines: lines });
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      lines.push(text);
      if (maxWidth === undefined) fillText.call(this, text, x, y);
      else fillText.call(this, text, x, y, maxWidth);
    };
  });
  await page.goto(path);
  await expect(page).toHaveTitle('My Pharmacy v25｜測試用 DEMO');
  await expect(page.getByRole('note').filter({ hasText: warning })).toBeVisible();
  const index = await page.request.get('./simulation/index.json');
  expect(index.ok()).toBeTruthy();
  const { codes } = await index.json();
  const response = await page.request.get('./simulation/' + codes.DEMO31.manifest);
  expect(response.ok()).toBeTruthy();
  const publication: TeacherPublication = await response.json();
  return publication.edition;
}

async function pick(page: Page, rack: string, slot: number) {
  await page.getByRole('button', { name: rack, exact: true }).click();
  await select3DSlot(page, slot);
  await page.getByRole('dialog', { name: '藥品標籤' }).getByRole('button', { name: '確定選擇' }).click();
}

async function expectResults(page: Page) {
  await page.getByRole('button', { name: '查看整場結果' }).click();
  await expect(page.getByText(/整體準確率 100.0%/)).toBeVisible();
  await expect(page.locator('.operation-summary')).toContainText(warning);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '下載 PNG', exact: true }).click();
  expect(await sharp(await readFile((await (await download).path())!)).metadata())
    .toMatchObject({ format: 'png', width: 1800 });
  const drawn = await page.evaluate(() => (window as unknown as { demoPngLines: string[] }).demoPngLines);
  expect(drawn.join('')).toContain(warning);
  expect(drawn.join('')).toContain('整體準確率 100.0%');
}

test('teacher fixed order uses the five imported placements and rejects edit operations', async ({ page }) => {
  const edition = await openDemo(page);
  expect(edition.pharmacy.racks.flatMap(({ placements }) => placements)).toHaveLength(5);
  await page.getByRole('button', { name: '教師指定藥局', exact: true }).click();
  await page.getByLabel('教師代碼').fill('demo31');
  await page.getByRole('button', { name: '載入教師藥局' }).click();
  await page.getByLabel('學生姓名').fill('工程測試');
  await page.getByRole('button', { name: '開始評量' }).click();
  await expect(page.getByRole('heading', { name: edition.cases[0].title })).toBeVisible();
  await expect(page.getByRole('button', { name: /藥局沒有賣|我要進貨/ })).toHaveCount(0);
  await pick(page, 'OTC-02', 0);
  await submit(page);
  await expect(page.getByText(/準確率 100.0%/)).toBeVisible();
  await page.getByRole('button', { name: '下一題' }).click();
  await expect(page.getByRole('heading', { name: edition.cases[1].title })).toBeVisible();
  await pick(page, 'RX-01', 0);
  await submit(page);
  await expect(page.getByText('處方三欄完全符合。')).toBeVisible();
  await expectResults(page);
});

test('personal uses self-stocked items with both imported questions', async ({ page }) => {
  const edition = await openDemo(page);
  const items = ['COMB_01', 'A10BA02'].map((id) => edition.pharmacy.medicines.find((m) => m.id === id)!);
  for (const medicine of items) {
    await page.getByRole('button', { name: '我要管理藥品' }).click();
    await page.getByRole('button', { name: /我要進貨/ }).click();
    await page.getByLabel('英文學名').fill(medicine.genericName);
    await page.getByLabel('劑量').fill(medicine.strength);
    if (medicine === items[0]) await page.getByLabel('商品名', { exact: true }).fill('工程測試商品名');
    await page.getByLabel(/^劑型/).selectOption(medicine.dosageFormId);
    await page.getByRole('button', { name: '新增藥品' }).click();
    await page.getByRole('button', { name: '返回首頁' }).click();
  }
  await page.getByRole('button', { name: '進入我的藥局' }).click();
  await page.getByRole('button', { name: '試玩 C-05 場景' }).click();
  await page.getByRole('button', { name: 'OTC-01', exact: true }).click();
  for (const [slot, medicine] of [...items, items[0]].entries()) {
    await page.getByLabel('搜尋學名或商品名').fill(medicine.genericName);
    await page.getByRole('button', { name: '選擇', exact: true }).click();
    await select3DSlot(page, slot);
  }
  await page.getByRole('button', { name: '返回藥局總覽' }).click();
  await page.getByRole('button', { name: '開始營業' }).click();
  await expect(page.getByRole('heading', { name: edition.cases[0].title })).toBeVisible();
  await pick(page, 'OTC-01', 0);
  const catalogue = page.getByRole('region', { name: '藥架目錄' });
  await expect(catalogue.getByRole('button', { name: /第 1 格/ })).toContainText(items[0].genericName);
  await expect(catalogue.getByRole('button', { name: /第 3 格/ })).toContainText(items[0].genericName);
  await expect(catalogue.getByRole('button', { name: /第 3 格/ })).toContainText('工程測試商品名');
  await select3DSlot(page, 2);
  await expect(page.getByRole('dialog')).toContainText('商品名 Brand Name');
  await expect(page.getByRole('dialog')).toContainText('工程測試商品名');
  await page.getByRole('button', { name: '確定選擇' }).click();
  await expect(page.getByRole('list', { name: '已選品項' }).getByRole('listitem')).toHaveCount(1);
  await submit(page);
  await expect(page.getByText(/準確率 100.0%/)).toBeVisible();
  await page.getByRole('button', { name: '下一題' }).click();
  await expect(page.getByRole('heading', { name: edition.cases[1].title })).toBeVisible();
  await pick(page, 'OTC-01', 1);
  await submit(page);
  await expect(page.getByText('處方三欄完全符合。')).toBeVisible();
  await expectResults(page);
});

test('empty personal stock retains both natural unavailability cases', async ({ page }) => {
  const edition = await openDemo(page, './?layout=c05');
  await page.getByRole('button', { name: '開始營業' }).click();
  for (const [index, question] of edition.cases.entries()) {
    await expect(page.getByRole('heading', { name: question.title })).toBeVisible();
    await page.getByRole('button', { name: '抱歉，這個我們藥局沒有賣', exact: true }).click();
    await submit(page);
    await expect(page.getByText(/準確率 100.0%/)).toBeVisible();
    if (index === 0) await page.getByRole('button', { name: '下一題' }).click();
  }
  await expectResults(page);
});

test.describe('tablet touch and keyboard confirmation', () => {
  test.use({ viewport: { width: 900, height: 1050 }, hasTouch: true });

  test('catalogue locates boxes and only confirmed 3D picks change the draft', async ({ page }) => {
    const edition = await openDemo(page);
    await page.route('**/simulation/versions/demo-teacher-v1.json', async (route) => {
      const response = await route.fetch();
      const publication: TeacherPublication = await response.json();
      // Exercise an occupied but unavailable slot without changing the published fixture.
      const variant = structuredClone(publication);
      const pharmacy = {
        ...variant.edition.pharmacy,
        racks: variant.edition.pharmacy.racks.map((rack) => ({
          ...rack, placements: rack.placements.map((placement) => ({
            ...placement, selectable: placement.selectable && placement.medicineId !== 'A02AC01',
          })),
        })),
      };
      await route.fulfill({ json: { ...variant, edition: { ...variant.edition, pharmacy } } });
    });
    await page.getByRole('button', { name: '教師指定藥局', exact: true }).tap();
    await page.getByLabel('教師代碼').fill('DEMO31');
    await page.getByRole('button', { name: '載入教師藥局' }).tap();
    await page.getByLabel('學生姓名').fill('觸控驗收');
    await page.getByRole('button', { name: '開始評量' }).tap();

    const catalogue = page.getByRole('region', { name: '藥架目錄' });
    const dialog = page.getByRole('dialog', { name: '藥品標籤' });
    const confirm = dialog.getByRole('button', { name: '確定選擇' });
    const selected = page.getByRole('list', { name: '已選品項' }).getByRole('listitem');
    const patience = page.locator('.operation-patience progress');
    const rack = (id: string) => page.getByRole('button', { name: id, exact: true }).tap();
    const back = () => page.getByRole('button', { name: '返回藥局總覽' }).tap();
    const medicine = edition.pharmacy.medicines.find(({ id }) => id === 'N02BE01')!;

    await rack('OTC-01');
    await expect(catalogue.getByRole('button')).toHaveCount(2);
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    await expect(page.getByRole('textbox')).toHaveCount(0);
    const row = catalogue.getByRole('button', { name: /第 2 格/ });
    await expect(row).toContainText(medicine.genericName);
    await expect(row).toContainText(medicine.strength);
    await expect(row).toContainText(formLabel(medicine.dosageFormId));
    await row.tap();
    await expect(row).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog).toHaveCount(0);
    await expect(selected).toHaveCount(0);
    await select3DSlot(page, 0, true);
    await expect(dialog).toHaveCount(0);

    await select3DSlot(page, 1, true);
    await expect(dialog).toContainText('學名 Generic Name');
    await expect(dialog).toContainText(medicine.genericName);
    await expect(dialog).toContainText('劑量 Strength');
    await expect(dialog).toContainText('劑型 Dosage Form');
    await expect(dialog.getByRole('button', { name: '取消', exact: true })).toBeFocused();
    await expect(selected).toHaveCount(0);
    const before = await patience.evaluate((bar: HTMLProgressElement) => bar.value);
    await expect.poll(() => patience.evaluate((bar: HTMLProgressElement) => bar.value)).toBeLessThan(before);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('[tabindex="-1"]:focus').locator('[aria-label="OTC-01 3D 藥架"]')).toHaveCount(1);
    await expect(selected).toHaveCount(0);

    await select3DSlot(page, 1, true);
    await page.keyboard.press('Tab');
    await expect(confirm).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(selected).toHaveCount(1);
    await select3DSlot(page, 2, true);
    await dialog.getByRole('button', { name: '取消', exact: true }).tap();
    await expect(selected).toHaveCount(1);
    await select3DSlot(page, 2, true);
    await confirm.tap();
    await expect(selected).toHaveCount(2);

    await back();
    await rack('OTC-02');
    await select3DSlot(page, 0, true);
    await expect(confirm).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(selected).toHaveCount(2);

    await back();
    await rack('OTC-04');
    await expect(catalogue).toContainText('不可選');
    await catalogue.getByRole('button').tap();
    await select3DSlot(page, 1, true);
    await expect(dialog).toHaveCount(0);
    await expect(selected).toHaveCount(2);
    await submit(page);
    await expect(page.getByText(/準確率 100.0%/)).toBeVisible();
    await page.getByRole('button', { name: '下一題' }).tap();

    await expect(page.getByRole('heading', { name: '藥袋' })).toBeVisible();
    await rack('OTC-02');
    await select3DSlot(page, 0, true);
    await confirm.tap();
    await expect(selected).toHaveCount(1);
    await back();
    await rack('RX-01');
    await select3DSlot(page, 0, true);
    await confirm.tap();
    await expect(selected).toHaveCount(1);
    await expect(selected).toContainText(edition.pharmacy.medicines.find(({ id }) => id === 'A10BA02')!.genericName);
    await submit(page);
    await expect(page.getByText('處方三欄完全符合。')).toBeVisible();
    await expect(catalogue.getByRole('button')).toHaveCount(1);
    await select3DSlot(page, 0, true);
    await expect(dialog).toHaveCount(0);
  });
});
