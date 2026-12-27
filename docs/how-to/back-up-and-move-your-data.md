# Back up and move your data

This guide shows you how to save everything Quizmage keeps to one file, load that file on this or another device, move your data from the old Quizzard address, delete the data of one tool, and delete all of it.

Quizmage saves your data only in the browser on the device you use. Each tool keeps its own data, separate from the other tools. The file is the only way to move your data to another device or browser.

Quizzes are the exception: they are not in that file, because their pictures, audio and video can be large. Save each quiz as its own file with **Save quiz file**; see [Make a quiz](make-a-quiz.md#save-share-and-print).

The following image shows **Settings** with **Your data**, **Storage**, **Export my data** and **Import data**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/back-up-and-move-your-data/settings-dark.png">
  <img src="../images/back-up-and-move-your-data/settings-light.png" alt="Settings with Theme, Background, Language, a Your data list for each tool, and the Export my data and Import data buttons." width="390">
</picture>

## Back up your data

1. Go to **Menu** > **Settings**.
2. Under **Storage**, select **Export my data**.

Your browser saves a file named `quizzard-data-` followed by the date and `.json`, for example `quizzard-data-2026-11-23.json`, and Quizmage shows a message with the file's name and size, such as "Saved “quizzard-data-2026-11-23.json” (4 KB) ✓". The file holds the settings of Quizmage (theme, background and language) and the data of every tool: your list of names, number of teams and the last teams you made, the Scores game and its history, the Answer sheet game, and from Quizzes the games in progress, choice of cards or list, and your last choices in the AI windows with the assistant you picked. The quizzes themselves are not in it. Nor are the secret keys of an online room, of a team's place in one, or of **Connect an assistant**: these stay on the device, and **Import data** does not take them from an older file.

## Restore your data

You can restore a file on the same device or on another one. To move your data, copy the file to the other device first.

1. Go to **Menu** > **Settings**.
2. Under **Storage**, select **Import data**.
3. Choose the file you exported. Quizmage checks it first.
4. In the **Replace your data?** window, select **Replace**.

Quizmage shows a message such as "Imported 6 items ✓". The data in the file replaces the data on this device. The quizzes on this device stay as they are. You can't undo this, so export first if you want a copy of what is there. To keep your data, select **Cancel**.

If the file can't be used, Quizmage doesn't ask to replace anything: it changes nothing and shows why:

- "This file isn't an export from Quizmage." — the file comes from another app.
- "Import failed — the file could not be read." — the file is damaged or is not an export.
- "That file is too large to import (max 50 MB)." — the file, or the tools' data in it, is too big. A real export is far smaller.

## Move from the old Quizzard address

Until December 2026 Quizmage was called Quizzard and lived at `simeontsvetanov.github.io/Quizzard/`. Your browser keeps saved data for each address, so Quizmage at `quizmage.com` starts empty. A copy of the old app that your browser or phone still has keeps its data. To move that data, follow these steps:

1. In the old copy, go to **Menu** > **Settings**. Under **Storage**, select **Export my data**.
2. For each quiz, open **Quizzes**, open the quiz, select **Quiz file, printing and music** and then **Save quiz file**. On a computer both are under the three dots at the top: **Save or share the quiz file**, then **Save quiz file**.
3. Open Quizmage at [quizmage.com](https://quizmage.com/). Go to **Menu** > **Settings**. Under **Storage**, select **Import data**, choose the export file and select **Replace**.
4. In **Quizzes**, select **Open a quiz file** and choose each quiz file.
5. Optional: remove the old copy from your device, and install Quizmage from `quizmage.com`. See [Install the app](install-the-app.md).

Step 3 replaces the data of Quizmage on this device. If you already use Quizmage at `quizmage.com`, skip step 3 and restore only the quiz files. See [Privacy and data](../about/privacy-and-data.md#separate-from-teamsync-and-gg-counter) for why the two addresses are apart.

## Keep your data on this device

Under **Storage**, **Kept permanently** shows **Yes ✓** or **Not yet**. To ask your browser not to clear Quizmage's data when space runs low, select **Keep data on this device**. If the browser refuses, Quizmage says so and suggests an export. A saved file is the safest copy.

## Delete the data of one tool

1. Go to **Menu** > **Settings**.
2. Under **Your data**, select **Clear** in the row of the tool.
3. In the window that asks "Delete … data?", select **Delete**.

The row reads **Nothing saved** afterwards. Other tools and the settings of Quizmage stay as they are. A tool without saved data has no **Clear**. **Clear** in the **Quizzes** row deletes every quiz on this device with its pictures, audio and video, so save the quizzes you want to keep with **Save quiz file** first.

## Delete all your data

1. Go to **Menu** > **Settings**.
2. Under **Delete**, select **Clear my data**.
3. In the **Delete all your data?** window, select **Delete**.

Quizmage shows "Your data was cleared ✓". Everything Quizmage and its tools saved on this device is gone: settings, lists of names, games, answer sheets and quizzes. You can't undo this. Other apps in the same browser are not affected, and neither are the TeamSync and GG Counter sites.

## Related

- [Settings](../reference/settings.md) — every option in **Settings**
- [Privacy and data](../about/privacy-and-data.md) — what Quizmage saves and where
- [Quizmage user documentation](../index.md)
