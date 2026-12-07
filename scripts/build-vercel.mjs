import { mkdir,readFile,writeFile } from 'node:fs/promises';

let page = await readFile('index.html','utf8');
const ids = [...page.matchAll(/^  \['([\w-]+)','[^'\n]+','[^'\n]+',\d{4},\d+,'/gm)].map(match=>match[1]);
if (ids.length < 24 || ids.length !== new Set(ids).size) throw new Error('Invalid catalogue IDs');

function replace(old,newValue) {
  if (!page.includes(old)) throw new Error('Vercel variant could not apply: ' + old.slice(0,75));
  page = page.replace(old,() => newValue);
}

replace("  footerAbout:['Biz",`  email:['Elektron pochta','Электронная почта','Email'],
  emailCode:['Tasdiqlash kodi','Код подтверждения','Verification code'],
  sendCode:['Kod yuborish','Отправить код','Send code'],
  sentCode:['Hisob mavjud bo‘lsa, pochtaga kod yuboriladi.','Если аккаунт существует, код будет отправлен по почте.','If the account exists, a code will be sent by email.'],
  badEmail:['Elektron pochta manzilini tekshiring.','Проверьте адрес электронной почты.','Check the email address.'],
  badCode:['Olti xonali kodni tekshiring yoki yangisini so‘rang.','Проверьте шестизначный код или запросите новый.','Check the six-digit code or request a new one.'],
  codeWait:['Biroz kutib, qayta urinib ko‘ring.','Немного подождите и повторите попытку.','Wait a moment and try again.'],
  footerAbout:['Biz`);
replace("  const signIn = '/account/continue?return_to=' + encodeURIComponent(accountPath(accountRoute,pendingCar?.id));",
  `  const email = page.querySelector('[name="email"]')?.value ?? '';`);
replace("    '<div class=\"account-actions\"><button type=\"submit\" class=\"button gold\">' + html(t(accountRoute)) + '</button></div>' +\n    '<p id=\"account-alert\" role=\"status\"></p><a id=\"provider-login\" class=\"button\" target=\"_top\" href=\"' + html(signIn) + '\" hidden>' +\n    html(t('providerLogin')) + '</a></form></section>';",
  `    '<label class="input-label">' + html(t('email')) + '<input class="field" name="email" type="email" autocomplete="email" maxlength="254" required value="' + html(email) + '"></label>' +
    '<button type="button" class="button" data-email-code>' + html(t('sendCode')) + '</button>' +
    '<label class="input-label">' + html(t('emailCode')) + '<input class="field" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>' +
    '<div class="account-actions"><button type="submit" class="button gold">' + html(t(accountRoute)) + '</button></div>' +
    '<p id="account-alert" role="status"></p></form></section>';`);
replace("  const button = event.target.closest('[data-logout]');",
  `  const codeButton = event.target.closest('[data-email-code]');
  if (codeButton) {
    const email = codeButton.form.elements.email;
    if (!email.reportValidity()) return;
    codeButton.disabled = true;
    try {
      await callApi('/api/email-code',{email:email.value,action:accountRoute});
      if (codeButton.isConnected) { $('account-alert').textContent = t('sentCode'); codeButton.form.elements.code.focus(); }
    } catch (error) { if (codeButton.isConnected) $('account-alert').textContent = t(error.message); }
    finally { codeButton.disabled = false; }
    return;
  }
  const button = event.target.closest('[data-logout]');`);
replace("  $('provider-login').hidden = true;", "  const credentials = new FormData(event.target);");
replace("      name:new FormData(event.target).get('displayName'),",
  "      name:credentials.get('displayName'),\n      email:credentials.get('email'),\n      code:credentials.get('code'),");
replace("    $('provider-login').hidden = error.message !== 'providerRequired';\n","");

await mkdir('public',{recursive:true});
await writeFile('public/index.html',page);
await writeFile('api/vehicle-ids.json',JSON.stringify(ids,null,2)+'\n');
