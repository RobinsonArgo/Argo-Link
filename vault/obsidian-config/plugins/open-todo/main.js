// Small local plugin: a command that opens To Do in its own tab.
// Homepage runs it at startup, right after it opens Home.
const { Plugin } = require("obsidian");

module.exports = class OpenTodo extends Plugin {
  onload() {
    this.addCommand({
      id: "open-todo-tab",
      name: "Open To Do in a new tab",
      callback: () => this.openTodo(),
    });
  }

  async openTodo() {
    const file = this.app.vault.getAbstractFileByPath("To Do.md");
    if (!file) return;
    const open = this.app.workspace
      .getLeavesOfType("markdown")
      .find((leaf) => leaf.view.file && leaf.view.file.path === file.path);
    if (open) {
      this.app.workspace.setActiveLeaf(open, { focus: true });
      return;
    }
    await this.app.workspace.getLeaf("tab").openFile(file);
  }
};
