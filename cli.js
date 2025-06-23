#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import chalk from 'chalk';
import inquirer from 'inquirer';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const file = path.join(__dirname, 'notes.json');
const configFile = path.join(__dirname, 'config.json');
const command = process.argv[2];
const input = process.argv[3];

// Ensure files exist
if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify([]));
if (!fs.existsSync(configFile)) {
    fs.writeFileSync(configFile, JSON.stringify({ theme: "default", password: "", folders: {} }));
}

let notes = JSON.parse(fs.readFileSync(file, 'utf-8'));
let config = JSON.parse(fs.readFileSync(configFile, 'utf-8'));

const saveNotes = () => fs.writeFileSync(file, JSON.stringify(notes, null, 2));
const saveConfig = () => fs.writeFileSync(configFile, JSON.stringify(config, null, 2));

const THEMES = {
    default: chalk.bgBlue.white,
    dark: chalk.bgBlack.white,
    light: chalk.bgWhite.black,
    rainbow: chalk.hex('#ff69b4').bgCyanBright,
};

const getRandomStyle = () => {
    const styles = [
        chalk.bgBlue.white,
        chalk.bgCyan.black,
        chalk.bgGreen.black,
        chalk.bgMagenta.black,
        chalk.bgYellow.black,
        chalk.bgWhite.black,
        chalk.bgRed.white,
        chalk.bgGray.white,
        chalk.bgBlackBright.green,
        chalk.bgGreenBright.black,
        chalk.bgRgb(255, 105, 180).white, // hot pink
    ];
    return styles[Math.floor(Math.random() * styles.length)];
};

const getStyle = () => {
    if (config.theme === 'rainbow') {
        return getRandomStyle; 
    }
    return () => THEMES[config.theme] || THEMES.default;
};

// Version tracking per note
const addVersion = (note, newText) => {
    if (!note.versions) note.versions = [];
    note.versions.push({ time: new Date().toLocaleString(), text: newText });
};

// Require password to access
const requirePassword = async () => {
    if (!config.password) return true;
    const { password } = await inquirer.prompt([
        { type: 'password', name: 'password', message: 'Enter password:' }
    ]);
    const inputHash = crypto.createHash('sha256').update(password).digest('hex');
    if (inputHash !== config.password) {
        console.log(chalk.bgRed.white(" Incorrect password."));
        process.exit(1);
    }
};

(async () => {
// Command: theme
if (command === 'theme') {
    const themeName = input;
    if (!THEMES[themeName]) {
        console.log(chalk.red(" Invalid theme. Available: default, dark, light, rainbow."));
        process.exit(1);
    }
    config.theme = themeName;
    saveConfig();
    console.log(chalk.green(` Theme changed to "${themeName}"`));
}

// Command: password (set/change)
else if (command === 'setpass') {
    const answer = await inquirer.prompt([
        { type: 'password', name: 'password', message: 'Set a password:' }
    ]);
    config.password = crypto.createHash('sha256').update(answer.password).digest('hex');
    saveConfig();
    console.log(chalk.green(" Password set."));
}

// Add note
else if (command === 'add') {
    await requirePassword();
    if (!input) {
        console.log(chalk.bgRed.white(' Please provide a note. '));
        process.exit(1);
    }

    const tags = input.match(/@\w+/g) || [];
    const folders = tags.map(tag => tag.slice(1));
    const cleaned = input.replace(/@\w+/g, '').trim();

    const note = {
        id: crypto.randomUUID(),
        text: cleaned,
        time: new Date().toLocaleString(),
        archived: false,
        tags,
        folder: folders[0] || null, 
        versions: []
    };

    notes.push(note);
    saveNotes();
    console.log(chalk.bgGreen.black(" Note added! "));
}

// List
else if (command === 'list') {
    await requirePassword();
    const showArchived = process.argv.includes('--archived');
    const sortByLatest = process.argv.includes('--sort=latest');
    const tagFilters = process.argv.filter(arg => arg.startsWith('@')).map(t => t.toLowerCase());

    let filtered = notes.filter((n) => n.archived === showArchived);

    if (tagFilters.length > 0) {
        filtered = filtered.filter(note =>
            tagFilters.every(tag => note.tags.map(t => t.toLowerCase()).includes(tag))
        );
    }

    const sorted = sortByLatest
        ? [...filtered].sort((a, b) => new Date(b.time) - new Date(a.time))
        : filtered;

    if (sorted.length === 0) {
        console.log(chalk.bgYellow.black(" No notes found! "));
    } else {
        const getStyleFn = getStyle();
        console.log(chalk.bold.underline(showArchived ? "\nArchived Notes:\n" : "\nYour Notes:\n"));
        sorted.forEach((note, i) => {
            const style = getStyleFn();
            console.log(style(`${i + 1}. ${note.text} `));
            if (note.folder) console.log(chalk.yellow(`Folder: ${note.folder}`));
            if (note.tags?.length) console.log(chalk.green(`Tags: ${note.tags.join(', ')}`));
            console.log(chalk.gray(`Date: ${note.time}`));
            console.log();
        });
    }
}

// Archive
else if (command === 'archive') {
    await requirePassword();
    const index = parseInt(input) - 1;
    if (isNaN(index) || index < 0 || index >= notes.length) {
        console.log(chalk.bgRed.white(" Invalid note number. "));
        process.exit(1);
    }

    notes[index].archived = true;
    saveNotes();
    console.log(chalk.bgGray.white(` Archived note ${index + 1}.`));
}

// Edit
else if (command === 'edit') {
    await requirePassword();
    const index = parseInt(input) - 1;
    if (isNaN(index) || index < 0 || index >= notes.length) {
        console.log(chalk.bgRed.white(" Invalid note number. "));
        process.exit(1);
    }

    const oldNote = notes[index];
    console.log(chalk.bgYellow.black(`\nEditing Note ${index + 1}`));
    const answer = await inquirer.prompt([
        {
            type: 'input',
            name: 'updatedText',
            message: 'Edit your note:',
            default: oldNote.text,
        }
    ]);

    const newText = answer.updatedText.trim();
    if (newText === oldNote.text) {
        console.log(chalk.gray(" No changes made."));
    } else {
        addVersion(oldNote, oldNote.text);
        oldNote.text = newText;
        oldNote.time = new Date().toLocaleString();
        saveNotes();
        console.log(chalk.bgGreen.black(`\n Note ${index + 1} updated!`));
    }
}

// Versions
else if (command === 'history') {
    await requirePassword();
    const index = parseInt(input) - 1;
    if (isNaN(index) || index < 0 || index >= notes.length) {
        console.log(chalk.bgRed.white(" Invalid note number. "));
        process.exit(1);
    }

    const note = notes[index];
    if (!note.versions?.length) {
        console.log(chalk.gray(" No history available."));
    } else {
        console.log(chalk.bold(`\n📜 Version History of Note ${index + 1}:\n`));
        note.versions.forEach((v, i) => {
            console.log(chalk.yellow(`${i + 1}. ${v.text}`));
            console.log(chalk.gray(`   ${v.time}`));
        });
    }
}

// Delete
// Delete (supports multiple or all)
// Delete (supports multiple or all, and shows content before confirm)
else if (command === 'delete') {
    await requirePassword();
    const toDelete = input?.toLowerCase();
    const visibleNotes = notes.filter(n => !n.archived);

    if (!toDelete) {
        console.log(chalk.bgRed.white(" Please provide note numbers or 'all'. "));
        process.exit(1);
    }

    // Delete all
    if (toDelete === 'all') {
        if (visibleNotes.length === 0) {
            console.log(chalk.gray(" No visible notes to delete."));
            process.exit(0);
        }

        console.log(chalk.bold(`\n Notes to be deleted:\n`));
        visibleNotes.forEach((note, i) => {
            console.log(chalk.yellow(`${i + 1}. ${note.text}`));
        });

        const confirm = await inquirer.prompt([
            {
                type: 'confirm',
                name: 'sure',
                message: `Are you sure you want to delete ALL ${visibleNotes.length} notes?`,
                default: false,
            }
        ]);

        if (confirm.sure) {
            notes = notes.filter(n => n.archived); // Keep only archived
            saveNotes();
            console.log(chalk.bgRed.white(` Deleted all visible notes.`));
        } else {
            console.log(chalk.gray(" Deletion cancelled."));
        }
    }

    // Delete specific notes
    else {
        const parts = toDelete.split(/[\s,]+/).map(p => parseInt(p) - 1).filter(n => !isNaN(n));
        const invalid = parts.filter(i => i < 0 || i >= visibleNotes.length);

        if (invalid.length > 0) {
            console.log(chalk.bgRed.white(` Invalid note numbers: ${invalid.map(n => n + 1).join(', ')}`));
            process.exit(1);
        }

        const toRemoveNotes = parts.map(i => visibleNotes[i]);

        console.log(chalk.bold(`\n📌 Notes to be deleted:\n`));
        toRemoveNotes.forEach((note, idx) => {
            console.log(chalk.yellow(`${parts[idx] + 1}. ${note.text}`));
        });

        const confirm = await inquirer.prompt([
            {
                type: 'confirm',
                name: 'sure',
                message: `Are you sure you want to delete these ${toRemoveNotes.length} notes?`,
                default: false,
            }
        ]);

        if (confirm.sure) {
            const idsToDelete = toRemoveNotes.map(n => n.id);
            notes = notes.filter(n => !idsToDelete.includes(n.id));
            saveNotes();
            console.log(chalk.bgRed.white(` Deleted notes: ${parts.map(i => i + 1).join(', ')}`));
        } else {
            console.log(chalk.gray(" Deletion cancelled."));
        }
    }
}



// Append
else if (command === 'append') {
    await requirePassword();
    const index = parseInt(input) - 1;
    const extraText = process.argv.slice(4).join(" ");
    if (isNaN(index) || index < 0 || index >= notes.length) {
        console.log(chalk.bgRed.white(" Invalid note number. "));
        process.exit(1);
    }

    if (!extraText) {
        console.log(chalk.bgRed.white(" Please provide text to append. "));
        process.exit(1);
    }

    addVersion(notes[index], notes[index].text);
    notes[index].text += ' ' + extraText;
    notes[index].time = new Date().toLocaleString();
    saveNotes();
    console.log(chalk.bgGreen.black(` Appended to note ${index + 1}.`));
}

// Search
else if (command === 'search') {
    await requirePassword();
    const keyword = input?.toLowerCase();
    if (!keyword) {
        console.log(chalk.bgRed.white(" Please provide a search term. "));
        process.exit(1);
    }

    const results = notes.filter(n => n.text.toLowerCase().includes(keyword));
    if (results.length === 0) {
        console.log(chalk.bgYellow.black(" No matching notes found! "));
    } else {
        console.log(chalk.bold.underline(`\n🔍 Found ${results.length} matching note(s):\n`));
        results.forEach((note, i) => {
            const style = getStyle();
            console.log(style(` ${i + 1}. ${note.text} `));
            console.log(chalk.gray(` ${note.time}`));
            console.log();
        });
    }
}

// Stats
else if (command === 'stats') {
    await requirePassword();
    const total = notes.length;
    const archived = notes.filter(n => n.archived).length;
    const tags = [...new Set(notes.flatMap(n => n.tags))];
    const latest = notes.sort((a, b) => new Date(b.time) - new Date(a.time))[0];

    console.log(chalk.bold("\n Stats:\n"));
    console.log(`Total Notes      : ${total}`);
    console.log(`Archived         : ${archived}`);
    console.log(`Unique Tags      : ${tags.length} (${tags.join(', ')})`);
    if (latest) {
        console.log(`Latest Note      : ${latest.text}`);
        console.log(`Time             : ${latest.time}`);
    }
    console.log();
}

// Export
else if (command === 'export') {
    await requirePassword();
    const os = await import('os');
    const downloadsDir = path.join(os.homedir(), 'Downloads');

    const timestamp = new Date()
        .toISOString()
        .replace(/[:]/g, '-')
        .replace('T', '_')
        .slice(0, 19);

    const fileName = `notes_${timestamp}.txt`;
    const exportPath = path.join(downloadsDir, fileName);

    const text = notes
        .filter(n => !n.archived)
        .map(n => `• ${n.text} (${n.time})`)
        .join('\n');

    fs.writeFileSync(exportPath, text);
    console.log(chalk.bgGreen.black(`\n Exported to: ${exportPath}\n`));
}

// Help
else if (command === 'help') {
    console.log(chalk.bold.yellow('\n NoteTool CLI Usage:\n'));
    console.log(' ' + chalk.cyan('n add "Note here @tag1 @tag2"') + '            → Add a new note');
    console.log(' ' + chalk.cyan('n list [--sort=latest] [@tag1 @tag2]') + '     → List notes with tag filters');
    console.log(' ' + chalk.cyan('n delete <note_number>') + '                   → Delete a note (confirm)');
    console.log(' ' + chalk.cyan('n delete <note_number>,<note_number>....') + ' → Delete multiple notes (confirm)');
    console.log(' ' + chalk.cyan('n delete all') + '                             → Delete all note (confirm)');
    console.log(' ' + chalk.cyan('n edit <note_number>') + '                     → Edit a note with versioning');
    console.log(' ' + chalk.cyan('n append <note_number> "text"') + '            → Append to a note');
    console.log(' ' + chalk.cyan('n archive <note_number>') + '                  → Archive a note');
    console.log(' ' + chalk.cyan('n search "keyword"') + '                       → Search notes');
    console.log(' ' + chalk.cyan('n export') + '                                 → Export notes');
    console.log(' ' + chalk.cyan('n stats') + '                                  → Show statistics');
    console.log(' ' + chalk.cyan('n history <note_number>') + '                  → Show edit history');
    console.log(' ' + chalk.cyan('n theme <themeName>') + '                      → Change color theme');
    console.log(' ' + chalk.cyan('n setpass') + '                                → Set/Change password');
    console.log(' ' + chalk.cyan('n help') + '                                   → Show help\n');
}

// Invalid
else {
    console.log(chalk.red(' Invalid command. Use ') + chalk.cyan('n help') + chalk.red(' to see available commands.'));
}
})();
