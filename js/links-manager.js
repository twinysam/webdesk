// ==========================================================================
// MODULE: LinksManager
// Shared custom link storage and presentation
// ==========================================================================
window.LinksManager = (() => {
  const STORAGE_KEY = "userLinks";
  const managers = new WeakMap();
  const t = (key, params) => window.I18nManager ? I18nManager.getString(key, params) : key;
  const categoryOf = (link) => typeof link.category === "string" ? link.category.trim() : "";

  function getLinks() {
    try {
      const links = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!Array.isArray(links)) return [];
      return links.filter((link) => link && typeof link === "object" && !Array.isArray(link))
        .map((link) => {
          const result = { ...link };
          if (typeof result.name !== "string") result.name = "";
          if (typeof result.url !== "string") result.url = "";
          const category = categoryOf(link);
          if (category) result.category = category;
          else delete result.category;
          return result;
        });
    } catch { return []; }
  }

  function groupLinks(links) {
    const groups = new Map();
    groups.set("", { category: "", items: [] });
    links.forEach((link, index) => {
      const category = categoryOf(link);
      if (!groups.has(category)) groups.set(category, { category, items: [] });
      groups.get(category).items.push({ link, index });
    });
    return Array.from(groups.values()).filter((group) => group.items.length);
  }

  function getCategories() {
    return groupLinks(getLinks()).map((group) => group.category).filter(Boolean);
  }

  function canonicalCategory(value, links) {
    const name = typeof value === "string" ? value.trim() : "";
    return links.map(categoryOf).find((category) =>
      category && category.toLowerCase() === name.toLowerCase()) || name;
  }

  function withCategory(link, category) {
    const result = { ...link };
    if (category) result.category = category;
    else delete result.category;
    return result;
  }

  function saveLinks(links) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(links));
    if (window.BackupManager) BackupManager.recordChange();
    window.dispatchEvent(new CustomEvent("webdesk:linksUpdated", { detail: links }));
    return true;
  }

  // Retain the previous category order even if the first link in a group moves.
  function saveGroups(links, order) {
    const groups = groupLinks(links);
    const rank = (category) => category === "" ? -1 :
      (order.includes(category) ? order.indexOf(category) : order.length);
    groups.sort((a, b) => rank(a.category) - rank(b.category));
    const ordered = groups.flatMap((group) => group.items.map((item) => item.link));
    return (window.settingsSaveLinks || saveLinks)(ordered);
  }

  function addLink(name, url, category) {
    const links = getLinks();
    const order = links.map(categoryOf);
    links.push(withCategory({ name: name.trim(), url: url.trim() }, canonicalCategory(category, links)));
    return saveGroups(links, order);
  }

  function updateLink(index, patch) {
    const links = getLinks();
    if (!links[index]) return false;
    const order = links.map(categoryOf);
    const previous = categoryOf(links[index]);
    const category = "category" in patch ? canonicalCategory(patch.category, links) : previous;
    const link = withCategory({ ...links[index], ...patch }, category);
    if (category !== previous) {
      links.splice(index, 1);
      links.push(link);
    } else links[index] = link;
    return saveGroups(links, order);
  }

  function deleteLink(index) {
    const links = getLinks();
    if (!links[index]) return false;
    const order = links.map(categoryOf);
    links.splice(index, 1);
    return saveGroups(links, order);
  }

  function renameCategory(from, to) {
    const links = getLinks();
    const name = canonicalCategory(to, links);
    if (!from || !name) return false;
    const order = links.map((link) => categoryOf(link) === from ? name : categoryOf(link));
    return saveGroups(links.map((link) => categoryOf(link) === from ?
      withCategory(link, name) : link), order);
  }

  function deleteCategory(name, { keepLinks }) {
    const links = getLinks();
    const order = links.map(categoryOf);
    const others = links.filter((link) => categoryOf(link) !== name);
    const moved = links.filter((link) => categoryOf(link) === name)
      .map((link) => withCategory(link, ""));
    return saveGroups(keepLinks ? [...others, ...moved] : others, order);
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(label, action, icon, className = "btn btn-sm btn-outline-secondary") {
    const node = element("button", className);
    node.type = "button";
    if (icon) {
      node.appendChild(element("i", "bi " + icon));
      node.setAttribute("aria-label", label);
      node.title = label;
    } else node.textContent = label;
    node.addEventListener("click", action);
    return node;
  }

  function renderGrid() {
    const container = document.getElementById("custom-links-container");
    if (!container) return;
    const links = getLinks();
    container.replaceChildren();
    container.className = "custom-links-container links-cols-" +
      (links.length > 21 ? 4 : links.length > 14 ? 3 : links.length > 7 ? 2 : 1);
    container.appendChild(element("hr", "links-col-span"));
    const header = element("div", "links-col-span d-flex justify-content-between align-items-center mb-3");
    const title = element("h2", "m-0");
    title.append(element("i", "bi bi-link-45deg"), " " + t("tab_links"));
    const edit = element("a", "edit-links-pencil ms-2");
    edit.href = "#";
    edit.title = t("header_custom_links");
    edit.setAttribute("aria-label", edit.title);
    edit.appendChild(element("i", "bi bi-pencil-fill"));
    edit.addEventListener("click", (event) => { event.preventDefault(); showOverlay(); });
    header.append(title, edit);
    container.appendChild(header);
    const groups = groupLinks(links);
    groups.forEach(({ category, items }) => {
      const group = element("div", "desk-link-group");
      if (category) group.appendChild(element("div", "desk-link-heading", category));
      const list = element("ul");
      items.forEach(({ link }) => {
        const row = element("li");
        const anchor = element("a", "", typeof link.name === "string" && link.name || String(link.url || ""));
        anchor.href = SafeLink.url(link.url) || "#";
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        row.appendChild(anchor);
        list.appendChild(row);
      });
      group.appendChild(list);
      container.appendChild(groups.length === 1 && !category ? list : group);
    });
  }

  function destroyManager(container) {
    const state = managers.get(container);
    if (state) state.sortables.forEach((sortable) => sortable.destroy());
    managers.delete(container);
  }

  function renderManager(container, options = {}) {
    if (!container) return;
    let state = managers.get(container);
    if (!state) {
      state = { sortables: [], addOpen: !options.settings, edit: null };
      managers.set(container, state);
    }
    state.sortables.forEach((sortable) => sortable.destroy());
    state.sortables = [];
    container.replaceChildren();
    const links = getLinks();
    const groups = groupLinks(links);
    if (!groups.some((group) => !group.category)) groups.unshift({ category: "", items: [] });
    const refresh = () => renderManager(container, options);
    const commit = (operation) => {
      const previous = state.edit;
      state.edit = null;
      if (operation() === false) state.edit = previous;
      refresh();
    };
    const undo = (snapshot) => {
      if (options.onUndo) options.onUndo(snapshot, () => commit(() => (window.settingsSaveLinks || saveLinks)(snapshot)));
    };
    const datalist = element("datalist");
    const listId = options.settings ? "settingsLinkCategories" : "overlayLinkCategories";
    datalist.id = listId;
    getCategories().forEach((category) => {
      const option = element("option");
      option.value = category;
      datalist.appendChild(option);
    });
    container.appendChild(datalist);

    function field(form, label, type, value, required, category = false) {
      const wrapper = element("label", "link-field");
      wrapper.appendChild(element("span", "", t(label)));
      const input = element("input", "form-control bg-dark text-white border-secondary");
      input.type = type;
      input.value = value || "";
      input.required = !!required;
      if (category) input.setAttribute("list", listId);
      wrapper.appendChild(input);
      form.appendChild(wrapper);
      return input;
    }

    if (options.settings) {
      container.appendChild(button(t("btn_add_link"), () => {
        state.addOpen = !state.addOpen;
        refresh();
      }, null, "btn btn-success mb-3"));
    }
    if (state.addOpen) {
      const form = element("form", "link-entry-form");
      const url = field(form, "label_url", "url", "", true);
      url.placeholder = "https://";
      const name = field(form, "label_link_name", "text", "");
      const category = field(form, "label_link_category", "text", "", false, true);
      const submit = element("button", "btn btn-success", t("btn_add"));
      submit.type = "submit";
      form.appendChild(submit);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        commit(() => addLink(name.value, url.value, category.value));
      });
      container.appendChild(form);
    }

    const groupContainer = element("div", "link-manager-groups");
    container.appendChild(groupContainer);
    const lists = [];
    function cancelOnEscape(form) {
      form.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          state.edit = null;
          refresh();
        }
      });
    }
    function formActions(form) {
      const save = element("button", "btn btn-sm btn-success", t("btn_save_changes"));
      save.type = "submit";
      form.append(save, button(t("btn_cancel_edit"), () => { state.edit = null; refresh(); }));
    }
    groups.forEach(({ category, items }) => {
      const group = element("section", "link-manager-group");
      const header = element("div", "link-group-header");
      group.appendChild(header);
      if (state.edit && state.edit.type === "rename" && state.edit.category === category) {
        const form = element("form", "link-inline-form");
        const input = field(form, "label_link_category", "text", category, true);
        formActions(form);
        cancelOnEscape(form);
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const name = canonicalCategory(input.value, links);
          if (!name) return;
          if (name !== category && getCategories().includes(name) && !window.confirm(t("link_merge_warning"))) return;
          commit(() => renameCategory(category, name));
        });
        header.appendChild(form);
      } else {
        header.appendChild(element("strong", "link-group-name", category || t("link_uncategorized")));
        header.appendChild(element("span", "link-group-count", String(items.length)));
        if (category) {
          header.appendChild(button(t("link_rename"), () => {
            state.edit = { type: "rename", category }; refresh(); focusEdit();
          }));
          header.appendChild(button(t("link_delete_category"), () => {
            state.edit = { type: "delete", category }; refresh(); focusEdit();
          }, null, "btn btn-sm btn-outline-danger"));
        }
      }
      if (state.edit && state.edit.type === "delete" && state.edit.category === category) {
        const dialog = element("div", "link-delete-dialog");
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-label", t("link_delete_category") + " " + category);
        dialog.appendChild(element("strong", "", t("link_delete_category") + " " + category));
        dialog.appendChild(element("p", "", t(items.length === 1 ? "link_count_one" : "link_count_many", { count: items.length })));
        const cancel = button(t("btn_cancel_edit"), () => { state.edit = null; refresh(); });
        cancel.autofocus = true;
        dialog.appendChild(cancel);
        [true, false].forEach((keepLinks) => {
          dialog.appendChild(button(t(keepLinks ? "link_keep_uncategorized" : "link_delete_links_too", { count: items.length }), () => {
            const snapshot = getLinks();
            commit(() => {
              const result = deleteCategory(category, { keepLinks });
              if (result) undo(snapshot);
              return result;
            });
          }, null, keepLinks ? "btn btn-sm btn-outline-secondary" : "btn btn-sm btn-danger"));
        });
        cancelOnEscape(dialog);
        group.appendChild(dialog);
      }
      const list = element("ul", "link-group-list");
      lists.push({ list, category });
      items.forEach(({ link, index }) => {
        const row = element("li", "link-manager-row");
        row.dataset.index = String(index);
        if (state.edit && state.edit.type === "link" && state.edit.index === index) {
          const form = element("form", "link-inline-form");
          const url = field(form, "label_url", "url", link.url, true);
          const name = field(form, "label_link_name", "text", link.name);
          const cat = field(form, "label_link_category", "text", category, false, true);
          formActions(form);
          cancelOnEscape(form);
          form.addEventListener("submit", (event) => {
            event.preventDefault();
            commit(() => updateLink(index, { name: name.value.trim(), url: url.value.trim(), category: cat.value }));
          });
          row.appendChild(form);
        } else {
          const handle = element("i", "bi bi-list sort-handle text-secondary");
          handle.setAttribute("aria-hidden", "true");
          row.appendChild(handle);
          const info = element("div", "link-row-info");
          info.append(element("strong", "", typeof link.name === "string" && link.name || String(link.url || "")),
            element("small", "", String(link.url || "")));
          row.appendChild(info);
          row.appendChild(button(t("link_edit"), () => {
            state.edit = { type: "link", index }; refresh(); focusEdit();
          }, "bi-pencil"));
          row.appendChild(button(t("link_delete"), () => {
            const snapshot = getLinks();
            commit(() => {
              const result = deleteLink(index);
              if (result) undo(snapshot);
              return result;
            });
          }, "bi-trash", "btn btn-sm btn-outline-danger"));
        }
        list.appendChild(row);
      });
      group.appendChild(list);
      groupContainer.appendChild(group);
    });
    function focusEdit() {
      const target = container.querySelector(".link-inline-form input, .link-delete-dialog button");
      if (target) target.focus();
    }
    state.activateSorting = () => {
      if (typeof Sortable === "undefined" || state.sortables.length) return;
      lists.forEach(({ list }) => {
        state.sortables.push(new Sortable(list, {
          group: "links", handle: ".sort-handle", animation: 150,
          onEnd: () => {
            const reordered = [];
            lists.forEach(({ list: target, category }) => {
              Array.from(target.children).forEach((row) => {
                const link = links[Number(row.dataset.index)];
                if (link) reordered.push(withCategory(link, category));
              });
            });
            commit(() => (window.settingsSaveLinks || saveLinks)(reordered));
          }
        }));
      });
    };
    state.activateSorting();
  }

  async function showOverlay() {
    let wrapper = document.getElementById("linksOverlayWrapper");
    if (wrapper) return;
    wrapper = element("div");
    wrapper.id = "linksOverlayWrapper";
    const overlay = element("div", "links-overlay");
    const header = element("div", "links-overlay-header");
    header.appendChild(element("h5", "text-white m-0", t("header_custom_links")));
    const body = element("div", "links-overlay-body");
    const manager = element("div", "links-overlay-manager");
    const close = () => {
      destroyManager(manager);
      document.removeEventListener("keydown", keydown);
      wrapper.remove();
    };
    const keydown = (event) => { if (event.key === "Escape") close(); };
    header.appendChild(button(t("btn_cancel_edit"), close, "bi-x-lg", "links-overlay-close"));
    body.appendChild(manager);
    overlay.append(header, body);
    wrapper.appendChild(overlay);
    document.body.appendChild(wrapper);
    document.addEventListener("keydown", keydown);
    renderManager(manager);
    try {
      if (window.AppManager) await AppManager.loadSortable();
      if (wrapper.isConnected) managers.get(manager)?.activateSorting();
    } catch { /* Editing remains available if the optional drag library fails. */ }
  }

  window.addEventListener("webdesk:linksUpdated", renderGrid);
  window.addEventListener("storage", (event) => { if (event.key === STORAGE_KEY) renderGrid(); });
  return { getLinks, groupLinks, getCategories, saveLinks, addLink, updateLink, deleteLink,
    renameCategory, deleteCategory, renderManager, destroyManager, renderGrid, showOverlay, init: renderGrid };
})();
