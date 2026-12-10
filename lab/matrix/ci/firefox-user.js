// A fresh Firefox profile that opens straight on the page it was given: no welcome tabs, no default-browser prompt.
user_pref('browser.shell.checkDefaultBrowser', false);
user_pref('browser.aboutwelcome.enabled', false);
user_pref('browser.startup.homepage_override.mstone', 'ignore');
user_pref('startup.homepage_welcome_url', '');
user_pref('startup.homepage_welcome_url.additional', '');
user_pref('datareporting.policy.dataSubmissionEnabled', false);
user_pref('datareporting.policy.firstRunURL', '');
user_pref('toolkit.telemetry.reportingpolicy.firstRun', false);
user_pref('browser.tabs.warnOnClose', false);
user_pref('browser.sessionstore.resume_from_crash', false);
user_pref('app.update.enabled', false);
user_pref('trailhead.firstrun.didSeeAboutWelcome', true);
user_pref('termsofuse.acceptedVersion', 999);
user_pref('termsofuse.acceptedDate', '1700000000000');
user_pref('termsofuse.bypassNotification', true);
