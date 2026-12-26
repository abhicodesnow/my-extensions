# LeetForces

Codeforces with LeetCode's layout: the problem on the left, VS Code's editor on the right, **Run** and **Submit** on top.

**Set up** (Linux with systemd): `./helper/install.sh` once, then load `extension/` in `brave://extensions` (Developer mode → Load unpacked).

- **Run** (Ctrl+') compiles your code on this laptop and tries every sample and your own test cases. Crashes show the line. C++17/20/23 and Python 3.
- **Submit** (Ctrl+Enter) fills in Codeforces' own submit page in a background tab, closes it, and shows the verdict as it's judged. If Codeforces wants to check you're human, that tab comes forward so you can answer. (It has to be a tab: Codeforces' pages stop loading inside another page.)
- **Accepted code goes to GitHub**, to your private repo `codeforces-solutions` (a copy is in `~/Documents`), with a README sorted by rating and topic. During a contest it waits on this laptop. Set up once with `./helper/github.sh`; it uses this laptop's `gh` sign-in, so the browser holds no token. Code it missed (sent from the normal page, or the page was closed before the verdict) is saved when you next open a problem while logged in: the last 30 days, and contest solutions 3 hours after you sent them. Your own words in that README are kept outside the marked part.
- Code and test cases are saved per problem, in this browser. **⋯** keeps your code as the template for new problems.
- **Normal page**, or the extension's icon, switches the layout off and on.

**How Run works:** Brave from the Snap Store can't start `g++`, so systemd listens on `127.0.0.1:38418` and starts `helper/runner.py` for each click. Nothing runs in between. Only this extension is answered. Your program runs in a sealed box (`bwrap`): no internet, none of your files, 2 GB at most. `./helper/install.sh remove` takes it out.

**Limits:** interactive problems and ones that read files can't be checked by Run. If a problem accepts several answers, "Wrong Answer" can be wrong, and it says so. After moving this folder, run the installer again.

**Tests:** in `test/`: `npm i && npm test`, on a stand-in Codeforces (nothing is sent to the real one). It needs four pages saved from Codeforces, which aren’t in the repo because they belong to Codeforces: open `/problemset/problem/4/A`, `/problemset/problem/2050/C`, `/contest/2050` and `/contest/2050/problem/G`, and save each as HTML in `test/pages/` as `problemset_4_A.html`, `problemset_2050_C.html`, `contest_2050.html` and `contest_2050_G.html`. `editor/` holds the recipe for `extension/editor`.
