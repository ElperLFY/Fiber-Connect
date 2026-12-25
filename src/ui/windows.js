export function createModalController({ dialog, eyebrow, title, body, footer, onError = () => {} }) {
  if (!dialog || !eyebrow || !title || !body || !footer) {
    throw new Error('Il controller delle finestre richiede tutti i contenitori della finestra modale.');
  }

  return function openModal({ eyebrow: eyebrowText = 'PROGETTO', title: titleText, body: bodyContent, buttons = [] }) {
    eyebrow.textContent = eyebrowText;
    title.textContent = titleText;
    body.replaceChildren();
    footer.replaceChildren();

    if (typeof bodyContent === 'string') {
      const paragraph = document.createElement('p');
      paragraph.className = 'modal-copy';
      paragraph.textContent = bodyContent;
      body.append(paragraph);
    } else if (bodyContent) {
      body.append(bodyContent);
    }

    for (const item of buttons) {
      const button = document.createElement('button');
      button.className = 'button ' + (item.primary ? 'button-primary' : 'button-quiet');
      button.type = 'button';
      button.textContent = item.label;
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          await item.action?.();
          if (item.close !== false && dialog.open) dialog.close();
        } catch (error) {
          onError(error);
        } finally {
          button.disabled = false;
        }
      });
      footer.append(button);
    }

    if (!dialog.open) dialog.showModal();
  };
}
