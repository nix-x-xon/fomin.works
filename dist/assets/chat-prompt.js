// "Ask an AI about me": without JavaScript each service button (its mark and name) is a plain link to the service. With it, each opens a
// short preview of the prompt that explains what the service will do with it, prefills it where the service allows,
// and offers to copy it where it does not (Gemini).
const promptBox = document.querySelector('#contact .prompt');
const question = promptBox.querySelector('blockquote');
const promptText = question.textContent.trim();
const copyPromptButton = promptBox.querySelector('.copy-prompt');
const promptHint = promptBox.querySelector('.prompt-hint');
copyPromptButton.hidden = false;
promptHint.textContent = '';

const dialog = document.querySelector('#chat-preview');
const choices = dialog.querySelector('.preview-services');
const copy = dialog.querySelector('.preview-copy');
const launch = dialog.querySelector('.preview-open');
const help = dialog.querySelector('.preview-help');
const status = dialog.querySelector('.preview-status');
const destinations = new Map();
for (const link of promptBox.querySelectorAll('a[data-service]')) {
  const name = link.dataset.service;
  if (!destinations.has(name)) {
    const url = new URL(link.href);
    if (name !== 'Gemini') url.searchParams.set('q', promptText);
    destinations.set(name, url.href);
    const logo = promptBox.querySelector(`.ai-tile[data-service="${name}"] .chat-logo`);
    const option = document.createElement('button');
    option.type = 'button'; option.dataset.service = name;
    option.setAttribute('aria-label', name);
    option.append(logo.cloneNode(true), Object.assign(document.createElement('span'), { textContent: name }));
    choices.append(option);
  }
  const button = document.createElement('button');
  button.type = 'button';
  for (const attr of ['class', 'data-service', 'aria-label', 'title', 'tabindex', 'aria-hidden']) if (link.hasAttribute(attr)) button.setAttribute(attr, link.getAttribute(attr));
  button.append(...link.childNodes);
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', dialog.id);
  link.replaceWith(button);
}
dialog.querySelector('.preview-body').append(Object.assign(document.createElement('blockquote'), { textContent: promptText }));

const instructions = {
  ChatGPT: 'Sending opens ChatGPT and starts its answer.',
  Claude: 'Continue to Claude to review the prompt in a new chat.',
  Gemini: 'Copy the prompt, then open Gemini and paste it into the chat.',
  Grok: 'Continue to Grok to review and send the prompt.'
};
let service;
let revision = 0;
function choose(name) {
  service = name;
  revision++;
  for (const button of choices.children) button.setAttribute('aria-pressed', String(button.dataset.service === name));
  launch.href = destinations.get(name);
  launch.textContent = name === 'ChatGPT' ? 'Send to ChatGPT' : 'Open ' + name;
  launch.hidden = name === 'Gemini';
  copy.classList.toggle('pill-btn--primary', launch.hidden);
  help.textContent = instructions[name];
  status.textContent = '';
}

function openPreview(name) {
  choose(name);
  dialog.showModal();
  dialog.querySelector('.preview-body').scrollTop = 0;
}

function selectPrompt(box) {
  const range = document.createRange();
  range.selectNodeContents(box.querySelector('blockquote'));
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

// Copies the prompt; says so in `hint` (and flashes "Copied!" beside the page's copy button).
async function copyPrompt(box, hint) {
  const started = revision;
  try {
    await navigator.clipboard.writeText(promptText);
    if (box === dialog && started !== revision) return;
    hint.textContent = 'Prompt copied.';
    if (box !== dialog) {
      hint.classList.add('visually-hidden'); // "Copied!" says it on screen; the status line says it to a screen reader
      const shown = box.querySelector('.prompt-copy-wrap .copy-feedback');
      shown.classList.add('is-shown');
      clearTimeout(shown.copyTimer);
      shown.copyTimer = setTimeout(() => { shown.classList.remove('is-shown'); hint.textContent = ''; }, 2000);
    }
  } catch {
    if (box === dialog && started !== revision) return;
    selectPrompt(box);
    hint.classList.remove('visually-hidden');
    hint.textContent = 'Prompt selected. Use your device’s Copy command.';
  }
  if (box === dialog && service === 'Gemini') {
    launch.hidden = false;
    copy.classList.remove('pill-btn--primary');
    help.textContent = 'Open Gemini, paste the prompt and send it when you’re ready.';
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.service) {
    if (choices.contains(button)) choose(button.dataset.service);
    else openPreview(button.dataset.service);
  } else if (button.matches('.copy-prompt')) {
    const box = button.closest('.prompt');
    copyPrompt(box, box.querySelector('.prompt-hint'));
  }
});
copy.addEventListener('click', () => copyPrompt(dialog, status));
dialog.querySelector('.preview-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { revision++; });
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
