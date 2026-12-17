// Android waitlist form. Posts to the Fillr backend, which stores one row per
// email and answers the same whether the address is new or already listed.
(function () {
  var API = 'https://test-production-8d2a.up.railway.app/waitlist/android';
  var forms = document.querySelectorAll('form[data-waitlist]');

  forms.forEach(function (form) {
    var status = form.querySelector('.waitlist-status');
    var button = form.querySelector('button[type="submit"]');
    var input = form.querySelector('input[type="email"]');

    function say(message, kind) {
      status.textContent = message;
      status.className = 'waitlist-status' + (kind ? ' ' + kind : '');
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var email = input.value.trim();

      if (!input.checkValidity() || !email) {
        say('Please enter a valid email address.', 'error');
        input.focus();
        return;
      }

      button.disabled = true;
      say('Adding you to the list…');

      fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: email,
          source: form.getAttribute('data-source') || 'website',
          website: form.querySelector('input[name="website"]').value
        })
      })
        .then(function (response) {
          if (response.ok) {
            form.classList.add('done');
            say("You're on the list. We'll email you once, the day Fillr lands on Android. Sorted.", 'success');
            input.value = '';
            return;
          }
          if (response.status === 429) {
            say('Too many tries — please wait a bit and try again.', 'error');
          } else if (response.status === 400) {
            say('Please enter a valid email address.', 'error');
          } else {
            say("Something went wrong on our end. Please try again shortly.", 'error');
          }
        })
        .catch(function () {
          say("Couldn't reach Fillr just now. Check your connection and try again.", 'error');
        })
        .finally(function () {
          button.disabled = false;
        });
    });
  });
})();
