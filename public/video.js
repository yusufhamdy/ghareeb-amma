/* video.js - static word pages with a challenge video: the card shows the video's thumbnail as a link, and nothing
   from YouTube (script or player) loads until the reader taps it. The tap swaps the link for the player
   (youtube-nocookie.com), started by that tap. Without scripts, the link opens the video on YouTube. */
(function () {
  function play(link) {
    var frame = document.createElement('iframe');
    frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(link.getAttribute('data-yt')) + '?autoplay=1&playsinline=1&rel=0';
    frame.title = link.getAttribute('aria-label');
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    var box = document.createElement('div');
    box.className = 'yt';
    box.appendChild(frame);
    link.parentNode.replaceChild(box, link);
    frame.focus();
  }

  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a.yt[data-yt]');
    if (!link || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    play(link);
  });
})();
