export function createProjectLibrary({
  state,
  createProject,
  normalizeProject,
  ensureOpticalInventory,
  saveProject,
  loadProject,
  listProjects,
  deleteProject,
  persistProject,
  setStoredProjectId,
  renderAll,
  setSaveState,
  setStatus,
  toast,
  openModal,
  getMap,
  confirmUser = message => window.confirm(message),
  $ = selector => document.querySelector(selector),
}) {
  async function activateImportedProject(project, { overwrite = false } = {}) {
    const importedProject = normalizeProject(project);
    ensureOpticalInventory(importedProject);
    await persistProject();
    await saveProject(importedProject, { overwrite });
    state.project = importedProject;
    state.selectedId = null;
    state.dirty = false;
    setStoredProjectId(state.project.id);
    const map = getMap();
    if (map) {
      map.loadProject(state.project);
      map.setProjectView(state.project.settings.map);
    }
    renderAll();
    setSaveState('Salvato in locale');
    setStatus('Progetto importato e salvato localmente');
    toast(
      overwrite
        ? 'Progetto locale sostituito dopo conferma'
        : 'Progetto importato senza sovrascrivere dati locali',
      'success',
    );
  }

  async function switchToStoredProject(id) {
    await persistProject();
    const project = await loadProject(id);
    if (!project) {
      throw new Error('Il progetto selezionato non esiste più nell’archivio locale.');
    }
    state.project = normalizeProject(project);
    ensureOpticalInventory(state.project);
    await saveProject(state.project, { overwrite: true });
    state.selectedId = null;
    state.dirty = false;
    setStoredProjectId(state.project.id);
    const map = getMap();
    if (map) {
      map.loadProject(state.project);
      map.setProjectView(state.project.settings.map);
    }
    renderAll();
    setSaveState('Salvato in locale');
    setStatus('Progetto aperto · ' + state.project.name);
    toast('Aperto “' + state.project.name + '”', 'success');
  }

  async function removeStoredProject(id) {
    const target = await loadProject(id);
    if (!target) {
      toast('Il progetto è già stato eliminato.', 'error');
      return;
    }
    if (!confirmUser(
      'Eliminare definitivamente “' + target.name
        + '” dall’archivio di questo browser? Questa operazione non può essere annullata.',
    )) return;

    const wasActive = state.project?.id === id;
    if (wasActive) await persistProject();
    await deleteProject(id);

    if (wasActive) {
      const remaining = await listProjects();
      state.project = remaining[0]
        ? normalizeProject(remaining[0])
        : createProject('Nuovo progetto FTTH');
      ensureOpticalInventory(state.project);
      state.selectedId = null;
      setStoredProjectId(state.project.id);
      const map = getMap();
      if (map) {
        map.loadProject(state.project);
        map.setProjectView(state.project.settings.map);
      }
      await saveProject(state.project, { overwrite: true });
      state.dirty = false;
      renderAll();
      setSaveState('Salvato in locale');
    }

    toast('Progetto eliminato', 'success');
    const dialog = $('#modal-dialog');
    if (dialog?.open) dialog.close();
    await openProjectLibrary();
  }

  async function openProjectLibrary() {
    const projects = await listProjects();
    const body = document.createElement('div');
    body.className = 'project-library';

    if (!projects.length) {
      const empty = document.createElement('p');
      empty.className = 'modal-copy';
      empty.textContent = 'Nessun progetto salvato in questo browser.';
      body.append(empty);
    }

    for (const project of projects) {
      const row = document.createElement('div');
      row.className = 'project-library-row';
      const copy = document.createElement('div');
      copy.className = 'project-library-copy';
      const title = document.createElement('strong');
      title.textContent = project.name || 'Progetto senza titolo';
      const meta = document.createElement('small');
      const changed = project.updatedAt
        ? new Date(project.updatedAt).toLocaleString('it-IT')
        : 'data non disponibile';
      meta.textContent = (project.features?.length || 0)
        + ' elementi · ultima modifica '
        + changed
        + (project.id === state.project?.id ? ' · APERTO' : '');
      copy.append(title, meta);

      const actions = document.createElement('div');
      actions.className = 'project-library-actions';
      const open = document.createElement('button');
      open.className = 'button button-primary';
      open.type = 'button';
      open.textContent = project.id === state.project?.id ? 'Attivo' : 'Apri';
      open.disabled = project.id === state.project?.id;
      open.addEventListener('click', async () => {
        try {
          await switchToStoredProject(project.id);
          $('#modal-dialog')?.close();
        } catch (error) {
          toast(error.message, 'error');
        }
      });

      const remove = document.createElement('button');
      remove.className = 'button button-danger-quiet';
      remove.type = 'button';
      remove.textContent = 'Elimina';
      remove.addEventListener('click', () => {
        removeStoredProject(project.id).catch(error => toast(error.message, 'error'));
      });
      actions.append(open, remove);
      row.append(copy, actions);
      body.append(row);
    }

    openModal({
      eyebrow: 'ARCHIVIO LOCALE',
      title: 'Progetti salvati',
      body,
      buttons: [{ label: 'Chiudi', primary: true }],
    });
  }

  return {
    activateImportedProject,
    switchToStoredProject,
    removeStoredProject,
    openProjectLibrary,
  };
}
