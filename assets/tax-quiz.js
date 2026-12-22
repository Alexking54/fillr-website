(function () {
  // ---- Update these every 1 July ----
  // rate: ATO cents per km, in dollars. startBy: last safe day to start a 12-week logbook for that year.
  var YEARS = {
    now:  { label: '2026–27', rate: 0.91, startBy: new Date(2027, 3, 7), startText: '7 April 2027' },
    last: { label: '2025–26', rate: 0.88 }
  };
  var KM_CAP = 5000;
  var CAR_LIMIT = 69674;   // most of a car's price that counts towards depreciation
  var DEPRECIATION = 0.25; // diminishing value over an 8-year effective life
  var SITE = '';
  var STORE = 'https://apps.apple.com/au/app/fillr/id6775182475';

  var LITRE = 1.9;         // example price per litre behind the fuel savings figure
  var fresh = function () { return { v: 2, at: 'year', trail: [], a: {}, week: '1', save: 10 }; };
  var state = fresh();

  // Range questions: [figure used in the sums, label]. The figure is the middle of the range.
  // Open-ended top ranges have no middle, so they use a figure a little above the cut-off.
  var R = {
    total: [[2500, 'Under 5,000 km'], [7500, '5,000 to 10,000 km'], [12500, '10,000 to 15,000 km'], [17500, '15,000 to 20,000 km'], [25000, '20,000 to 30,000 km'], [35000, '30,000 to 40,000 km'], [45000, 'Over 40,000 km']],
    share: [[0.05, 'Hardly any', 'Under 10%'], [0.2, 'A bit', '10% to 30%'], [0.4, 'A fair bit', '30% to 50%'], [0.6, 'More than half', '50% to 70%'], [0.8, 'Most of it', '70% to 90%'], [0.95, 'Nearly all of it', 'Over 90%']],
    fuel: [[15, 'Under $30'], [45, '$30 to $60'], [75, '$60 to $90'], [105, '$90 to $120'], [150, '$120 to $180'], [210, 'Over $180']],
    running: [[1000, 'Under $2,000'], [2500, '$2,000 to $3,000'], [3500, '$3,000 to $4,000'], [5000, '$4,000 to $6,000'], [7000, 'Over $6,000']],
    price: [[5000, 'Under $10,000'], [15000, '$10,000 to $20,000'], [25000, '$20,000 to $30,000'], [37500, '$30,000 to $45,000'], [52500, '$45,000 to $60,000'], [70000, '$60,000 to $80,000'], [90000, 'Over $80,000']],
    years: [[0.5, 'Less than a year'], [2, '1 to 3 years'], [4, '3 to 5 years'], [7.5, '5 to 10 years'], [12, 'Over 10 years']],
    interest: [[250, 'Under $500'], [1000, '$500 to $1,500'], [2250, '$1,500 to $3,000'], [4000, '$3,000 to $5,000'], [6000, 'Over $5,000']],
    lease: [[200, 'Under $400'], [550, '$400 to $700'], [850, '$700 to $1,000'], [1250, '$1,000 to $1,500'], [1750, 'Over $1,500']]
  };
  var opts = function (k) { return R[k].map(function (x, i) { return [String(i), x[1], x[2] || '']; }); };
  var val = function (k) { return state.a[k] === undefined ? 0 : R[k][state.a[k]][0]; };

  var Q = {
    year: { t: 'Which tax return is this for?', o: [
      ['now', '2026–27', 'The tax year we’re in now, ending 30 June 2027'],
      ['last', '2025–26', 'The year that ended 30 June 2026']] },
    vehicle: { t: 'What do you drive?', p: 'Payload is the most weight your vehicle is designed to carry. Check the owner’s manual, or take the kerb weight away from the GVM.', o: [
      ['car', 'A car, SUV or 4WD', 'Seats 8 or fewer, payload under 1 tonne'],
      ['light', 'A ute or van with a payload under 1 tonne', ''],
      ['heavy', 'A ute or van with a payload of 1 tonne or more', 'This includes some dual cabs'],
      ['other', 'A motorbike, or something with 9 or more seats', '']] },
    owner: { t: 'Whose vehicle is it?', o: [
      ['own', 'Mine, and it’s paid off', ''],
      ['loan', 'Mine, on a car loan', ''],
      ['lease', 'I lease it personally', 'Not through my employer or salary packaging'],
      ['novated', 'It’s on a novated lease', 'Paid through salary packaging'],
      ['others', 'My employer’s, or someone else’s', ''],
      ['company', 'My company’s or trust’s', '']] },
    trips: { t: 'What driving do you do for work?', o: [
      ['jobs', 'Between jobs, sites, clients or deliveries', 'Rideshare counts too'],
      ['bulky', 'Home to work, carrying bulky gear', 'I need it for the job and there’s nowhere secure to leave it at work'],
      ['commute', 'Just home to work and back', '']] },
    total: { t: 'How far do you drive in a year?', p: 'Count work and private driving. A rough guess is fine.', two: 1, o: opts('total') },
    share: { t: 'How much of that is for work?', p: 'Leave out your normal trip between home and work.', two: 1, o: opts('share') },
    fuel: { t: 'What do you spend on fuel or charging a week?', two: 1, o: opts('fuel'), ev: 1 },
    running: { t: 'What do the other running costs come to in a year?', p: 'Rego, insurance, servicing, tyres and repairs all together.', two: 1, o: opts('running') },
    interest: { t: 'How much car loan interest do you pay a year?', p: 'Just the interest, not the whole repayment.', two: 1, o: opts('interest') },
    lease: { t: 'What are your lease payments a month?', two: 1, o: opts('lease') },
    price: { t: 'What did you pay for it?', two: 1, o: opts('price') },
    years: { t: 'How long have you had it?', two: 1, o: opts('years') },
    logbook: { t: 'Do you have a 12-week logbook?', p: 'It counts if it’s from the last 5 years and still matches how you drive.', o: [
      ['yes', 'Yes, and it still matches my driving', ''],
      ['started', 'I’ve started one', ''],
      ['no', 'No', '']] },
    receipts: { t: 'Do you keep records of your car costs?', p: 'Things like servicing, rego, insurance and tyres.', o: [
      ['yes', 'Yes, all of them', ''], ['some', 'Some of them', ''], ['no', 'Not really', '']] }
  };

  var body = document.getElementById('quiz-body'), fill = document.getElementById('quiz-fill');
  var $ = function (id) { return document.getElementById(id); };
  var near = function (v) { return Math.round(v / 50) * 50; };
  var aud = function (v) { return '$' + Math.round(v).toLocaleString('en-AU'); };
  var isCar = function () { return state.a.vehicle === 'car' || state.a.vehicle === 'light'; };

  function next(k) {
    var a = state.a;
    if (k === 'year') return 'vehicle';
    if (k === 'vehicle') return 'owner';
    if (k === 'owner') return a.owner === 'own' || a.owner === 'loan' || a.owner === 'lease' ? 'trips' : 'result';
    if (k === 'trips') return a.trips === 'commute' ? 'result' : 'total';
    if (k === 'total') return 'share';
    if (k === 'share') return 'fuel';
    if (k === 'fuel') return 'running';
    if (k === 'running') return a.owner === 'lease' ? 'lease' : a.owner === 'loan' ? 'interest' : 'price';
    if (k === 'interest') return 'price';
    if (k === 'price') return 'years';
    if (k === 'years' || k === 'lease') return 'logbook';
    if (k === 'logbook') return 'receipts';
    return 'result';
  }
  function go(k) { state.trail.push(state.at); state.at = k; draw(true); }

  function draw(focus) {
    var k = state.at;
    fill.style.width = (k === 'result' ? 100 : Math.max(4, Object.keys(Q).indexOf(k) / Object.keys(Q).length * 100)) + '%';
    if (k === 'result') result(); else question(k);
    if (focus) {
      var h = body.querySelector('h2'); h.tabIndex = -1; h.focus({ preventScroll: true });
      var top = $('quiz').getBoundingClientRect().top;
      if (top < 0 || top > innerHeight / 2) $('quiz').scrollIntoView({ block: 'start' });
    }
  }

  function question(k) {
    var q = Q[k];
    body.innerHTML = '<h2>' + q.t + '</h2>' + (q.p ? '<p>' + q.p + '</p>' : '') +
      (q.ev ? '<label class="quiz-check"><input id="q-ev" type="checkbox"' + (state.ev ? ' checked' : '') + '> It’s fully electric</label>' : '') +
      '<div class="quiz-options' + (q.two ? ' two' : '') + '">' + q.o.map(function (o) {
        return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (state.a[k] === o[0]) + '">' + o[1] + (o[2] ? '<small>' + o[2] + '</small>' : '') + '</button>';
      }).join('') + '</div>' +
      (state.trail.length ? '<div class="quiz-nav"><button type="button" class="button secondary" data-back>Back</button></div>' : '');
  }

  function sums() {
    var y = YEARS[state.a.year], leased = state.a.owner === 'lease', pct = val('share'), w = val('total') * pct;
    var dep = leased ? 0 : (isCar() ? Math.min(val('price'), CAR_LIMIT) : val('price')) * Math.pow(1 - DEPRECIATION, val('years')) * DEPRECIATION;
    var cost = val('fuel') * 52 + val('running') + (leased ? val('lease') * 12 : state.a.owner === 'loan' ? val('interest') : 0) + dep;
    // Rounded to the nearest $50, because the answers are ranges
    return { w: w, pct: pct, cost: near(cost), dep: near(dep), cents: near(Math.min(w, KM_CAP) * y.rate), log: near(pct * cost) };
  }

  // Works out the headline, dollar figure and explanation.
  function verdict() {
    var a = state.a, y = YEARS[a.year], out = { trips: true };
    if (a.owner === 'novated') return { h: 'Neither method applies to a novated lease', money: 0, p: 'With a novated lease you don’t own the car for tax purposes, so you can’t claim its running costs. You may still be able to claim work parking and tolls your employer hasn’t paid back.' };
    if (a.owner === 'others') return { h: 'Neither method applies to this car', p: 'Both methods are only for a car you own or lease. If you paid for work-related costs like fuel yourself, you may be able to claim those actual costs.', trips: true };
    if (a.owner === 'company') return { h: 'Your business claims this one', p: 'Companies and trusts can’t use either method. They claim actual costs, and private use can bring fringe benefits tax into it. Ask your accountant how it applies to you.', trips: true };
    if (a.trips === 'commute') return { h: 'Your commute generally isn’t claimable', money: 0, p: 'Driving between home and your regular workplace generally counts as private, whichever method you use. If you start driving between sites or clients, take the quiz again.' };

    var s = sums(), canStart = a.year === 'now' && new Date() < new Date(y.startBy.getTime() + 864e5);
    out.s = s;
    if (!isCar()) {
      out.h = 'You’d claim actual costs'; out.money = s.log;
      out.p = 'The ATO doesn’t count your vehicle as a car, so neither method applies. You claim the work share of what it really costs: about ' + Math.round(s.pct * 100) + '% of ' + aud(s.cost) + '.' + (a.receipts === 'yes' ? '' : ' You’ll need records for each cost, so only count what you can back up.');
      out.why = 'There’s no set logbook rule for your vehicle, but a logbook is an easy way to show your work use.';
      return out;
    }
    out.bars = true;
    var logWins = s.log > s.cents, ready = a.logbook === 'yes' && a.receipts !== 'no';
    out.close = Math.abs(s.log - s.cents) < 0.15 * Math.max(s.log, s.cents);
    var gap = aud(Math.abs(s.log - s.cents));
    if (!logWins) {
      out.h = 'Cents per km likely suits you'; out.money = s.cents; out.best = 'cents';
      out.p = (s.log === s.cents ? 'Both methods come out about the same, and this one needs' : 'It comes out about ' + gap + ' ahead and needs') + ' less paperwork. You don’t need receipts, but you do need to show how you worked out your work kilometres.';
      out.why = 'You’ll still need a record of your work kilometres, and Fillr keeps one as you drive.';
    } else if (ready) {
      out.h = 'The logbook method likely suits you'; out.money = s.log; out.best = 'log';
      out.p = 'It comes out about ' + gap + ' ahead of cents per km, and you already have a logbook.' + (a.receipts === 'some' ? ' Only count the costs you have records for.' : '');
      out.why = 'Keep your odometer readings and costs up to date each year you rely on your logbook.';
    } else if (a.logbook === 'yes') {
      out.h = 'Cents per km is the safer claim for now'; out.money = s.cents; out.best = 'cents';
      out.p = 'The logbook method could be worth about ' + gap + ' more, but it needs records of your car costs. Track those down and it may be the better choice.';
      out.why = 'Keep every cost on record and the bigger claim is there next time.';
    } else if (a.year === 'last') {
      out.h = 'Cents per km likely suits you for ' + y.label; out.money = s.cents; out.best = 'cents';
      out.p = 'The logbook method looks about ' + gap + ' higher, but it needs a logbook that covers that year. You generally can’t make one after the fact.' + (a.logbook === 'started' ? ' The one you’ve started can help with a later return.' : '');
      out.why = 'Get your 12 weeks done this year so you have the choice next time.';
    } else if (a.logbook === 'started' || canStart) {
      out.h = 'A logbook could get you more'; out.money = s.log; out.best = 'log'; out.could = true;
      out.p = 'That’s about ' + gap + ' more than cents per km. ' + (a.logbook === 'started' ? 'Finish your 12 weeks in a row' : 'Start a 12-week logbook by ' + y.startText) + ' and keep records of your car costs to use this method for ' + y.label + '. Without them, you could still claim about ' + aud(s.cents) + ' using cents per km.';
      out.why = 'Fillr can take care of the 12 weeks.';
    } else {
      out.h = 'Cents per km likely suits you for ' + y.label; out.money = s.cents; out.best = 'cents';
      out.p = 'The logbook method looks about ' + gap + ' higher, but there generally isn’t time to fit 12 weeks in before 30 June. If you only just started driving for work, ask a tax agent, as your logbook may be able to run into the next year.';
      out.why = 'Start now and be ready for your next return.';
    }
    return out;
  }

  function bar(name, v, max, best) {
    return '<div class="quiz-row' + (best ? ' best' : '') + '"><div><span>' + name + '</span><strong>' + aud(v) + '</strong></div><b style="width:' + (max ? v / max * 100 : 0) + '%"></b></div>';
  }

  function result() {
    var v = verdict(), s = v.s, y = YEARS[state.a.year], h = '<h2>' + v.h + '</h2>';
    if (v.money !== undefined) h += '<span>' + (v.could ? 'Your likely claim with a logbook' : 'Your likely claim') + ' for ' + y.label + '</span><strong class="quiz-money">' + aud(v.money) + '</strong>';
    h += '<p>' + v.p + '</p>' + (v.close ? '<p><strong>It’s close.</strong> Your exact numbers could tip it the other way, so work out both before you lodge.</p>' : '');
    if (v.bars) {
      var max = Math.max(s.log, s.cents);
      h += bar('Logbook: ' + Math.round(s.pct * 100) + '% of ' + aud(s.cost) + ' in car costs', s.log, max, v.best === 'log') +
        bar('Cents per km: ' + Math.round(Math.min(s.w, KM_CAP)).toLocaleString('en-AU') + ' km at ' + Math.round(y.rate * 100) + 'c', s.cents, max, v.best === 'cents');
    }
    if (s) h += '<p class="fine-print">This is an estimate of your deduction, not your refund. It uses the middle of each range you picked' + (s.dep ? ', and includes about ' + aud(s.dep) + ' for the car losing value this year' : '') + '.</p>';

    if (v.trips) h += '<div class="quiz-block"><h3>Your logbook, sorted</h3><p>' + (v.why || 'A clear record of your work trips makes it easier to back up what you claim.') + '</p><ul>' +
      '<li><strong>Built around what the ATO asks for.</strong> Dates, start and end destinations, odometer readings, kilometres and the reason for each trip, kept together.</li>' +
      '<li><strong>Trips logged automatically.</strong> Fillr starts a trip when your phone connects to your vehicle and stops it when your phone disconnects.</li>' +
      '<li><strong>Work-use percentage worked out for you.</strong> No adding up trips in June.</li>' +
      '<li><strong>Fuel receipts on record.</strong> Snap them at the bowser.</li>' +
      '<li><strong>Ready to hand over.</strong> Export your records for your accountant with Fillr Plus.</li></ul></div>';

    var ev = s && state.ev;
    if (!ev) h += '<div class="quiz-block"><h3>' + (v.trips ? 'Save at the bowser too' : 'Fillr can still save you money') + '</h3><p>Fillr finds the cheapest fuel on your route using live government prices. See what paying a bit less would add up to.</p>' +
      '<div class="calc-fields">' + (s ? '' : '<div><label for="q-fuel">Your weekly fuel spend</label><select id="q-fuel">' + opts('fuel').map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === state.week ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div>') +
      '<div><label for="q-save">If you paid <span id="save-c"></span> less a litre</label><input id="q-save" type="range" min="1" max="40" step="1" value="' + state.save + '"></div></div>' +
      '<p class="quiz-save">About <strong id="save-out"></strong> saved a year</p><p class="fine-print">An example based on fuel at $' + LITRE.toFixed(2) + ' a litre. What you save depends on prices near you.</p></div>';

    h += '<div class="guide-cta"><p>' + (v.trips ? (ev ? 'Logbook sorted.' : 'Logbook sorted. Bowser sorted.') : 'Bowser sorted.') + '</p><a class="button primary" href="' + STORE + '">Download free on the App Store</a></div>' +
      '<p class="fine-print">On Android? <a href="' + SITE + 'index.html#android">Join the waitlist</a>. This is general information, not tax advice. Check with the ATO or a registered tax agent before you lodge.</p>' +
      '<div class="quiz-nav"><button type="button" class="button secondary" data-back>Back</button><button type="button" class="button secondary" data-reset>Start again</button></div>';
    body.innerHTML = h;
    if (!ev) savings();
  }

  function savings() {
    var litres = R.fuel[$('q-fuel') ? state.week : state.a.fuel][0] * 52 / LITRE;
    $('save-c').textContent = state.save + 'c';
    $('save-out').textContent = aud(Math.round(litres * state.save / 1000) * 10);
  }

  body.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.v) { state.a[state.at] = b.dataset.v; go(next(state.at)); }
    else if ('back' in b.dataset) { state.at = state.trail.pop(); draw(true); }
    else if ('reset' in b.dataset) { state = fresh(); draw(true); }
  });
  body.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'q-ev') state.ev = t.checked;
    else if (t.id === 'q-fuel') { state.week = t.value; savings(); }
    else if (t.id === 'q-save') { state.save = Number(t.value); savings(); }
  });
  draw(false);
})();
