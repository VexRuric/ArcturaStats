/* Regression check for the crash explanation: small made-up logs and crash files, no game data. Run: npm test */
global.window = global;
const assert = require('assert'), BR = require('../public/bugreport.js');

const T = (s, ms) => '[2026.12.15-23.47.' + s + ':' + ms + '][  1]';
const LOG = [
  'Log file open, 12/15/26 18:01:56',
  T('20', '000') + 'LogInit: Session CrashGUID >   UECC-Windows-TEST0001',
  T('22', '000') + 'LogAeonGameplayAbility: [Roshan_C_1] CommitAbility result=1 Ability=GA_MidBoss_MeleeSunder_C_2 Authority=1 PredKeyValid=1',
  T('25', '034') + 'LogAeonGameplayAbility: [Roshan_C_1]->[GA_MidBoss_MeleeSunder_C_2] EndAbility: bReplicateEndAbility=true bWasCancelled=false IsActiveBeforeSuper=true',
  T('25', '034') + 'LogAeonGameplayAbility: [Roshan_C_1]->[GA_MidBoss_MeleeSunder_C_2] EndAbility: bReplicateEndAbility=false bWasCancelled=true IsActiveBeforeSuper=false',
  T('25', '036') + 'LogAeonAbilitySystem: [DeterministicHit] Candidate: Mode=Active Source=None Target=Roshan_C_1 Effect=GE_MidBoss_MeleeSunderDmg_C BaseRaw=1',
  T('25', '036') + 'LogOutputDevice: Warning: ',
  '',
  'Script Stack (2 frames) :',
  '/Game/BP/GA_MidBoss_MeleeSunder.GA_MidBoss_MeleeSunder_C.ExecuteUbergraph_GA_MidBoss_MeleeSunder',
  '/Game/BP/AN_MontageEvent.AN_MontageEvent_C.Received_Notify',
  '',
  T('25', '812') + 'LogOutputDevice: Error: === Handled ensure: ===',
  T('25', '812') + 'LogOutputDevice: Error: Ensure condition failed: CurrentActorInfo && CurrentActorInfo->AbilitySystemComponent.IsValid()  [File:GameplayAbility.cpp] [Line: 1345]',
  T('25', '812') + 'LogOutputDevice: Error: [Callstack] 0x00007ff700000001 AeonVersus.exe!UGameplayAbility::execMakeOutgoingGameplayEffectSpec() []',
  T('25', '812') + 'LogOutputDevice: Error: [Callstack] 0x00007ff700000002 AeonVersus.exe!UAeonAbilitySystemComponent::HandleGameplayEvent() [C:\\src\\AeonAbilitySystemComponent.cpp:781]'
].join('\n');

const xml = (type, err) => '<FGenericCrashContext><RuntimeProperties><CrashGUID>UECC-Windows-TEST0001_0000</CrashGUID><IsEnsure>' + (type === 'Ensure') + '</IsEnsure><CrashType>' + type + '</CrashType><ErrorMessage>' + err + '</ErrorMessage><SecondsSinceStart>2</SecondsSinceStart><PCallStack>\n AeonVersus 0x00007ff700000000 + 1000 \n</PCallStack></RuntimeProperties></FGenericCrashContext>';

function explain(type, err, log) {
  const items = [{ kind: 'xml', name: 'CrashContext.runtime-xml', path: 'UECC-Windows-TEST0001_0000/CrashContext.runtime-xml', data: BR.parseCrashXml(xml(type, err)) }];
  if (log) items.push({ kind: 'log', name: 'AeonVersus.log', path: 'UECC-Windows-TEST0001_0000/AeonVersus.log', data: BR.parseGameLog(log) });
  return BR.analyze(BR.assemble(items), [], {}).crashes[0].cause;
}
const has = (list, re) => list.some(s => re.test(s));

/* the boss that dies mid-attack: ensure in MakeOutgoingGameplayEffectSpec */
let c = explain('Ensure', 'Ensure condition failed: CurrentActorInfo &amp;&amp; CurrentActorInfo-&gt;AbilitySystemComponent.IsValid()  [File:GameplayAbility.cpp] [Line: 1345]', LOG);
assert.strictEqual(c.rule, 'ability-context');
assert.strictEqual(c.confidence, 'likely');
assert(has(c.facts, /ended again after it had already ended/), 'double EndAbility');
assert(has(c.facts, /Source=None/), 'hit with no source');
assert(has(c.facts, /AeonAbilitySystemComponent\.cpp:781/), 'caller with source line');
assert(has(c.facts, /GA_MidBoss_MeleeSunder_C\.ExecuteUbergraph/), 'Blueprint script stack');
assert(has(c.doing, /MidBoss_MeleeSunder by Roshan/), 'boss ability listed');
assert(!has(c.facts.concat(c.doing), /C:\\src/), 'no folder path leaks');
assert(c.alts.length > 0 && c.fix.length > 0);

/* no log: the same ensure still matches from its own message, without the log evidence */
c = explain('Ensure', 'Ensure condition failed: CurrentActorInfo &amp;&amp; CurrentActorInfo-&gt;AbilitySystemComponent.IsValid()  [File:GameplayAbility.cpp] [Line: 1345]');
assert.strictEqual(c.rule, 'ability-context');
assert(!has(c.facts, /Source=None/));

/* other failures keep their own rules */
assert.strictEqual(explain('Crash', 'Unhandled Exception: EXCEPTION_ACCESS_VIOLATION reading address 0xffffffffffffffff').rule, 'access');
assert.strictEqual(explain('Ensure', 'Ensure condition failed: Foo != nullptr  [File:x.cpp] [Line: 1]').rule, 'ensure');
assert.strictEqual(explain('Crash', 'Something nobody has seen').rule, 'unknown');
/* a folder holding only the reporter's settings file is not a crash */
const empty = BR.assemble([{ kind: 'ini', name: 'CrashReportClient.ini', path: 'UECC-Windows-TEST0002/CrashReportClient.ini', data: {} }]);
assert.strictEqual(empty.crashes.length, 0);
assert.strictEqual(empty.skipped.length, 1);
console.log('crash rules: all checks passed');
