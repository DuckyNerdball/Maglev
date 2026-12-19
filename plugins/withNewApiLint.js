// Expo config plugin: Android Lint fails the build on a call that needs a newer Android than minSdk (24).
// Needed because `expo prebuild --clean` regenerates android/ on every CI run, and the project's own Gradle files
// are not where the app's other build settings live. Only NewApi and InlinedApi are checked: they are the two that
// break Android 7 to 10 phones at run time, and every other lint category would turn a green build red for
// reasons that have nothing to do with old phones.
const MARKER = 'maglev-newapi-lint';
const CHECKS = ['NewApi', 'InlinedApi'];
// The app and the engine module hold every line of our own Kotlin and Java. The Expo and React Native modules in
// node_modules are not ours to fix, so they are left alone.
const PROJECTS = [':app', ':maglev-engine'];

// withPlugin runs at once when the Android plugin is already applied (React Native's root build evaluates the
// projects before this block, so afterEvaluate would be refused) and later when it is not.
const lintBlock = () => `
// ${MARKER}
subprojects { sub ->
    if (${PROJECTS.map((p) => `sub.path == "${p}"`).join(' || ')}) {
        ["com.android.application", "com.android.library"].each { id ->
            sub.pluginManager.withPlugin(id) {
                sub.extensions.getByName("android").lint {
                    checkOnly ${CHECKS.map((c) => `"${c}"`).join(', ')}
                    fatal ${CHECKS.map((c) => `"${c}"`).join(', ')}
                    abortOnError true
                    checkDependencies false
                    // "stdout" prints the findings in the CI log; the html report is what the step uploads.
                    textReport true
                    textOutput sub.file("stdout")
                    htmlReport true
                    xmlReport false
                }
            }
        }
    }
}
`;

/** Pure transform: append the lint settings to the root android/build.gradle text. Idempotent. */
function applyNewApiLint(src) {
  if (src.includes(MARKER)) return src;
  return (src.endsWith('\n') ? src : src + '\n') + lintBlock();
}

function withNewApiLint(config) {
  const { withProjectBuildGradle } = require('expo/config-plugins');
  return withProjectBuildGradle(config, (c) => {
    c.modResults.contents = applyNewApiLint(c.modResults.contents);
    return c;
  });
}

module.exports = withNewApiLint;
module.exports.applyNewApiLint = applyNewApiLint;
module.exports.CHECKS = CHECKS;
module.exports.PROJECTS = PROJECTS;
