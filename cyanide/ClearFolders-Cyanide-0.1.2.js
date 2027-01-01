// ClearFolders for Cyanide / QuickLoader — 0.1.2, by Kobe
// @param: switch | hideClosed | Hide closed folder background | true
// @param: switch | hideOpen | Hide open folder background | true
// @param: slider | folderSize | Home Screen folder size (%) | 100 | 60-140
// @param: switch | liveRefresh | Live refresh (off = apply once) | true
//
// Uses Cyanide's documented JS bridge only. No native hooks, offsets, or
// modification of the runner. Changes are in-memory and reversible by respring.
(function () {
  'use strict';
  var TAG = '[ClearFolders-Cyanide] ';
  var known = Object.create(null), logged = Object.create(null);
  var hiddenByUs = new Map(), glassByUs = new Set(), scaledByUs = new Map();
  var closedImages = ['SBFolderIconImageView', 'SBHFolderIconImageView'];
  var closedBackgrounds = ['SBFolderIconBackgroundView', 'SBHFolderIconBackgroundView'];
  var openBackgrounds = ['SBFolderBackgroundView', 'SBHFolderBackgroundView'];
  var openContainers = ['SBFloatyFolderView', 'SBHFloatyFolderView', 'SBFolderView'];
  var rootLists = ['SBRootIconListView', 'SBHRootIconListView'];
  var miniGrids = ['_SBIconGridLiveWrapperView', '_SBIconGridWrapperView',
    'SBIconGridView', 'SBHIconGridView', 'SBHIconLayerView', 'SBFolderIconListView'];
  var clipClass = ['SBFloatyFolderBackgroundClipView', 'SBHFloatyFolderBackgroundClipView'];
  var excluded = ['SBDockView', 'SBDockIconListView', 'SBHAppLibraryView', 'SBAppLibraryView',
    'SBHLibraryCategoryView', 'SBHSearchController', 'SBHSearchView', 'SBFolderIconListView'];
  var warning = false;
  function once(key, msg) { if (!logged[key]) { logged[key] = true; log(TAG + msg); } }
  function ptr(v) {
    if (v === null || v === undefined || v === false) return '';
    var s = String(v).toLowerCase();
    if (/^0x[0-9a-f]+$/.test(s)) return s.replace(/^0x0+/, '0x') === '0x' ? '' : s.replace(/^0x0+/, '0x');
    return /^\d+$/.test(s) && Number(s) > 0 ? s : '';
  }
  function truth(v) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    return !!ptr(v) || v === 'true';
  }
  function cls(name) {
    if (known[name] === undefined) known[name] = ptr(r_class(name));
    return known[name];
  }
  function responds(obj, sel) { return !!obj && truth(r_responds(obj, sel)); }
  // All UIKit and CALayer operations, including getters, use the main thread.
  function send(obj, sel, a, b) { return r_msg2_main(obj, sel, a === undefined ? 0 : a, b === undefined ? 0 : b, 0, 0); }
  function get(obj, sel) { return responds(obj, sel) ? ptr(send(obj, sel)) : ''; }
  function first(obj, selectors) {
    for (var i = 0; i < selectors.length; i++) { var v = get(obj, selectors[i]); if (v) return v; }
    return '';
  }
  function type(obj) { return get(obj, 'class'); }
  function exact(t, names) { return names.some(function (n) { return !!t && cls(n) === t; }); }
  function kind(obj, name) {
    var c = cls(name);
    return !!c && responds(obj, 'isKindOfClass:') && truth(send(obj, 'isKindOfClass:', c));
  }
  function count(array) {
    if (!responds(array, 'count')) return -1;
    var n = Number(send(array, 'count'));
    return Number.isInteger(n) && n >= 0 && n <= 2000 ? n : -1;
  }
  function children(view, cap) {
    var a = get(view, 'subviews'), n = count(a), out = [];
    if (!a || n < 0 || !responds(a, 'objectAtIndex:')) return null;
    if (n > cap) return null;
    for (var i = 0; i < n; i++) {
      var child = ptr(send(a, 'objectAtIndex:', i));
      if (child) out.push(child);
    }
    return out;
  }
  function arrayItems(a, cap) {
    var n = count(a), out = [];
    if (!a || n < 0 || !responds(a, 'objectAtIndex:')) return out;
    for (var i = 0; i < Math.min(n, cap); i++) {
      var item = ptr(send(a, 'objectAtIndex:', i));
      if (item) out.push(item);
    }
    return out;
  }
  function bool(obj, sel) { return responds(obj, sel) && truth(send(obj, sel)); }
  // Cyanide Cylinder itself gates its effects on root folderView.isEditing.
  // Read only verified Boolean selectors; unknown state is never permission
  // to touch the layout. The manager is a secondary edit-mode signal.
  var editSources = [], editStatus = '';
  function prepareEditGuard(ic, mgr, rc) {
    var root = first(rc, ['folderView','rootFolderView','contentView']);
    var candidates = [
      {obj:root, name:'folderView.isEditing'},
      {obj:mgr, name:'iconManager.isEditing'},
      {obj:ic, name:'iconController.isEditing'}
    ];
    editSources = candidates.filter(function(c) { return responds(c.obj, 'isEditing'); });
    once('editing-source:' + editSources.map(function(c) { return c.name; }).join(','),
      'Edit-mode checks: ' + (editSources.map(function(c) { return c.name; }).join(', ') || 'unavailable; no layout changes'));
  }
  function readEditing() {
    var known = false;
    for (var i=0;i<editSources.length;i++) {
      var v = send(editSources[i].obj, 'isEditing');
      var s = String(v).toLowerCase();
      if (v === true || s === '1' || /^0x0*1$/.test(s)) return true;
      if (v === false || s === '0' || /^0x0+$/.test(s)) known = true;
      else return null;
    }
    return known ? false : null;
  }
  function canMutate() {
    var state = readEditing();
    if (state !== false) {
      var status = state === true ? 'editing' : 'unknown';
      if (editStatus !== status) log(TAG + (state === true ?
        'Paused: Home Screen editing active' : 'Paused: edit mode unavailable; no layout writes'));
      editStatus = status;
      return false;
    }
    if (editStatus === 'editing' || editStatus === 'unknown') log(TAG + 'Resumed: Home Screen editing inactive');
    editStatus = 'idle';
    return true;
  }

  function isGrid(t) { return exact(t, miniGrids); }
  // A bounded inspection must positively rule out icon content. An unknown
  // or oversized subtree is never hidden.
  function contentFree(view) {
    var q = [{v:view,d:0}], visited = new Set();
    while (q.length) {
      var item = q.shift(), v = item.v;
      if (visited.has(v)) continue;
      if (visited.size >= 24) return false;
      visited.add(v);
      var t = type(v);
      if (!t || isGrid(t) || exact(t, closedImages.concat(openContainers, clipClass, rootLists)) ||
          kind(v, 'SBIconView') || kind(v, 'SBIconImageView') || kind(v, 'SBIconListView')) return false;
      var ch = children(v, 20);
      if (ch === null || (item.d >= 3 && ch.length)) return false;
      ch.forEach(function (c) { q.push({v:c,d:item.d+1}); });
    }
    return true;
  }
  function hasGrid(view) {
    var q = [{v:view,d:0}], seen = new Set();
    while (q.length && seen.size < 20) {
      var item = q.shift();
      if (seen.has(item.v)) continue;
      seen.add(item.v);
      if (isGrid(type(item.v))) return true;
      if (item.d < 3) (children(item.v, 20) || []).forEach(function (c) { q.push({v:c,d:item.d+1}); });
    }
    return false;
  }
  function changeBackground(v, group, hide) {
    if (!v || !responds(v, 'isHidden') || !responds(v, 'setHidden:')) return;
    if (!contentFree(v)) return;
    var key = group + ':' + v;
    var before = bool(v, 'isHidden');
    if (hide && !before) {
      if (!canMutate()) return;
      send(v, 'setHidden:', 1);
      if (bool(v, 'isHidden')) { hiddenByUs.set(key, true); once(group + 'hidden', group + ' folder background hidden'); }
    } else if (!hide && hiddenByUs.has(key)) {
      if (!canMutate()) return;
      if (before) send(v, 'setHidden:', 0);
      hiddenByUs.delete(key);
    }
  }
  function removeGlass(v, folder, hide) {
    if (!hide || !bool(v, 'sbh_hasGlass') || !responds(v, 'sbh_removeGlass')) return;
    if (!canMutate()) return;
    send(v, 'sbh_removeGlass');
    if (!bool(v, 'sbh_hasGlass')) { glassByUs.add(folder); once('glass', 'Closed folder glass removed'); }
  }
  function closed(folder, hide) {
    var ch = children(folder, 40);
    if (!ch) return;
    var effect = get(folder, 'effectView');
    // Match the exact background getter and a separate verified mini-grid.
    var verifiedEffect = effect && ch.indexOf(effect) >= 0 && exact(type(effect), ['UIView']) &&
      ch.some(function (c) { return c !== effect && hasGrid(c); }) && contentFree(effect);
    if (verifiedEffect) changeBackground(effect, 'Closed', hide);
    ch.forEach(function (c) {
      var t = type(c);
      if (exact(t, closedBackgrounds)) changeBackground(c, 'Closed', hide);
      else if (hide && c !== effect && exact(t, ['UIView']) && contentFree(c) &&
          ch.some(function (s) { return s !== c && hasGrid(s); })) removeGlass(c, folder, hide);
    });
    var explicit = get(folder, 'backgroundView');
    if (explicit && ch.indexOf(explicit) >= 0 && exact(type(explicit), closedBackgrounds)) changeBackground(explicit, 'Closed', hide);
    if (hide) {
      // The exact icon-image class owns this private glass helper.
      // No generic icon or containing view is hidden.
      if (!(verifiedEffect && bool(effect, 'sbh_hasGlass'))) removeGlass(folder, folder, hide);
    } else if (glassByUs.has(folder)) {
      if (!canMutate()) return;
      if (!bool(folder, 'sbh_hasGlass') && responds(folder, 'applyGlass')) send(folder, 'applyGlass');
      glassByUs.delete(folder);
    }
  }
  function opened(root, hide) {
    // Scope traversal to the actively opened folder. Never hide its clip,
    // grid, title, icons, or other SpringBoard UI.
    if (!root || !exact(type(root), openContainers.concat(clipClass, openBackgrounds))) return;
    var q = [{v:root,d:0}], seen = new Set();
    while (q.length && seen.size < 80) {
      var item = q.shift(), v = item.v, t = type(v);
      if (seen.has(v)) continue;
      if (seen.size % 12 === 0 && !canMutate()) return;
      seen.add(v);
      if (exact(t, openBackgrounds)) { changeBackground(v, 'Open', hide); continue; }
      if (isGrid(t) || exact(t, closedImages) || kind(v, 'SBIconView') || kind(v, 'SBIconListView')) continue;
      var part = get(v, 'backgroundView');
      if (part && exact(type(part), openBackgrounds)) changeBackground(part, 'Open', hide);
      if (item.d < 5) (children(v, 40) || []).forEach(function (c) { q.push({v:c,d:item.d+1}); });
    }
  }
  // CALayer's numeric KVC field avoids passing a CGAffineTransform or
  // floating-point register arguments across the integer/pointer bridge.
  function ownedString(text) { return ptr(r_nsstr(text)); }
  function release(obj) { if (responds(obj, 'release')) send(obj, 'release'); }
  function number(text, temporaries) {
    var str = ownedString(text);
    if (!str) return '';
    temporaries.push(str);
    var c = cls('NSDecimalNumber');
    var n = responds(c, 'decimalNumberWithString:') ? ptr(send(c, 'decimalNumberWithString:', str)) : '';
    if (!n || !responds(n, 'retain')) return '';
    send(n, 'retain'); temporaries.push(n);
    return n;
  }
  function closeTo(n, factor, ctx) {
    if (!n || !responds(n, 'compare:')) return false;
    var k = String(factor), bounds = ctx.bounds[k];
    if (!bounds) {
      bounds = [number((factor - 0.0005).toFixed(5), ctx.tmp),
                number((factor + 0.0005).toFixed(5), ctx.tmp)];
      ctx.bounds[k] = bounds;
    }
    if (!bounds[0] || !bounds[1]) return false;
    var a = String(send(n, 'compare:', bounds[0])).toLowerCase();
    var b = String(send(n, 'compare:', bounds[1])).toLowerCase();
    var below = a === '-1' || /^0x[f]+$/.test(a) || a === '18446744073709551615';
    var above = b === '1' || /^0x0*1$/.test(b);
    // Only accept documented NSComparisonResult values, not unknown returns.
    var valid = function (x) { return x === '-1' || x === '0' || x === '1' ||
      /^0x(?:0+|0*1|f+)$/.test(x) || x === '18446744073709551615'; };
    return valid(a) && valid(b) && !below && !above;
  }
  function scale(folder, factor, ctx, transition) {
    var old = scaledByUs.get(folder);
    if (!old && factor === 1) return;
    if (bool(folder, 'isAnimating') || bool(folder, 'isAnimatingIconImageInfoChange')) return;
    var layer = get(folder, 'layer');
    if (!layer || !responds(layer, 'valueForKeyPath:') || !responds(layer, 'setValue:forKeyPath:')) return;
    // Leave active animations alone, including open/close transition layers.
    var keys = get(layer, 'animationKeys');
    if (keys && count(keys) !== 0) return;
    if (!ctx.key) { ctx.key = ownedString('transform.scale'); if (ctx.key) ctx.tmp.push(ctx.key); }
    if (!ctx.key) return;
    var val = ptr(send(layer, 'valueForKeyPath:', ctx.key));
    if (old && old.layer !== layer) { scaledByUs.delete(folder); old = null; }
    var ours = old && closeTo(val, old.factor, ctx);
    if (transition) factor = 1;
    if (factor === 1) {
      if (ours) {
        var one = number('1', ctx.tmp);
        if (!canMutate()) return;
        if (one) send(layer, 'setValue:forKeyPath:', one, ctx.key);
      }
      scaledByUs.delete(folder);
      return;
    }
    // Never overwrite an unknown existing scale (another layout tweak).
    if (!ours && !closeTo(val, 1, ctx)) {
      scaledByUs.delete(folder);
      once('external-scale', 'Skipped a folder with an existing non-standard scale');
      return;
    }
    if (ours && Math.abs(old.factor - factor) < 0.0001) return;
    var desired = ctx.desired[String(factor)] || (ctx.desired[String(factor)] = number(String(factor), ctx.tmp));
    if (!desired) return;
    if (!canMutate()) return;
    send(layer, 'setValue:forKeyPath:', desired, ctx.key);
    var result = ptr(send(layer, 'valueForKeyPath:', ctx.key));
    if (closeTo(result, factor, ctx)) {
      scaledByUs.set(folder, {layer:layer, factor:factor});
      once('scaled', 'Applied Home Screen folder size: ' + Math.round(factor * 100) + '%');
    } else once('scale-failed', 'Folder scaling did not verify; existing layout left alone');
  }
  function findFolders(root) {
    var q = [{v:root,d:0}], seen = new Set(), found = new Set();
    while (q.length && seen.size < 180) {
      var item = q.shift(), v = item.v;
      if (!v || seen.has(v)) continue;
      if (seen.size % 12 === 0 && !canMutate()) break;
      seen.add(v);
      var t = type(v);
      if (exact(t, closedImages)) { found.add(v); continue; }
      if (exact(t, excluded.concat(openContainers,clipClass)) || isGrid(t)) continue;
      if (kind(v, 'SBIconView')) {
        var iv = first(v, ['_iconImageView', 'iconImageView']);
        if (iv && exact(type(iv), closedImages)) found.add(iv);
        // Do not inspect ordinary app icon subtrees.
        if (iv) continue;
        (children(v, 16) || []).forEach(function(c) { if (exact(type(c), closedImages)) found.add(c); });
        continue;
      }
      if (kind(v, 'SBIconImageView')) continue;
      if (item.d < 6) (children(v, 80) || []).forEach(function (c) { q.push({v:c,d:item.d+1}); });
    }
    return Array.from(found);
  }
  function findOpenInContent(content) {
    var q = [{v:content,d:0}], seen = new Set();
    while (q.length && seen.size < 90) {
      var item = q.shift(), v = item.v;
      if (!v || seen.has(v)) continue;
      if (seen.size % 12 === 0 && !canMutate()) return '';
      seen.add(v);
      var t = type(v);
      if (exact(t, openContainers)) return v;
      if (exact(t, rootLists.concat(excluded,closedImages)) || kind(v,'SBIconView') || kind(v,'SBIconListView')) continue;
      if (item.d < 6) (children(v,40) || []).forEach(function(c) { q.push({v:c,d:item.d+1}); });
    }
    return '';
  }
  // Cyanide's home_layout.m obtains the Home Screen pages from the
  // icon manager, not the legacy SBIconController.currentRootIconList.
  // Only list views returned from the root folder are eligible.
  function homePages(ic, mgr, rc) {
    var pages = new Set(), roots = [], route = '';
    var dock = get(mgr, 'dockListView') || get(ic, 'dockListView');
    function add(v, source) {
      if (!v || !kind(v, 'SBIconListView') ||
          exact(type(v), excluded.concat(openContainers))) return;
      if (v === dock) return;
      pages.add(v);
      if (!route) route = source;
    }
    ['folderView','rootFolderView','contentView'].forEach(function(sel) {
      var v = get(rc, sel);
      if (!v || roots.indexOf(v) >= 0) return;
      roots.push(v);
      var a = get(v, 'iconListViews');
      arrayItems(a, 32).forEach(function(lv) {
        add(lv, 'rootFolderController.' + sel + '.iconListViews');
      });
    });
    if (!pages.size) add(get(ic, 'currentRootIconList'), 'legacy currentRootIconList');
    if (!pages.size && rc) {
      var v = first(rc, ['currentIconListView','currentIconList']);
      if (v && exact(type(v), rootLists)) add(v, 'legacy root controller');
    }
    // Fall back to the exact root-list classes inside the known root view,
    // never to an unscoped SpringBoard-wide walk.
    if (!pages.size) {
      roots.forEach(function(root) {
        var q = [{v:root,d:0}], visited = new Set();
        while (q.length && visited.size < 100) {
          var it = q.shift(), v = it.v;
          if (!v || visited.has(v)) continue;
          visited.add(v);
          var t = type(v);
          if (exact(t, rootLists)) { add(v, 'scoped root view'); continue; }
          if (exact(t, excluded.concat(openContainers, closedImages)) ||
              isGrid(t) || kind(v, 'SBIconView') || kind(v, 'SBIconListView')) continue;
          if (it.d < 6) (children(v, 50) || []).forEach(function(c) { q.push({v:c,d:it.d+1}); });
        }
      });
    }
    once('discovery:' + pages.size + ':' + route,
      'Home Screen discovery: iconManager=' + (mgr ? 'yes' : 'no') +
      ', rootFolderController=' + (rc ? 'yes' : 'no') +
      ', root views=' + roots.length + ', pages=' + pages.size +
      (route ? ' via ' + route : ''));
    return {pages:Array.from(pages), roots:roots};
  }
  function activeFolder(ic, mgr, rc, roots) {
    var oc = first(mgr, ['_openFolderController','openFolderController']) ||
             first(ic, ['_openFolderController','openFolderController']);
    if (!oc) {
      var cc = first(mgr, ['_currentFolderController','currentFolderController']) ||
               first(ic, ['_currentFolderController','currentFolderController']);
      if (cc && rc && cc !== rc) oc = cc;
    }
    if (oc && oc !== rc) {
      var direct = first(oc, ['folderView','contentView','view']);
      if (direct) {
        if (exact(type(direct), openContainers)) return direct;
        var found = findOpenInContent(direct);
        if (found) return found;
      }
    }
    var content = get(ic, 'contentView'), open = findOpenInContent(content);
    if (open) return open;
    // On newer versions, the floaty folder is a sibling of the root view.
    // Look only in that view's immediate container, not in every window.
    for (var i=0;i<roots.length;i++) {
      var parent = get(roots[i], 'superview');
      if (parent) {
        open = findOpenInContent(parent);
        if (open) return open;
      }
    }
    return '';
  }
  var running = false;
  function tick() {
    if (running) return;
    running = true;
    var ctx = {tmp:[], key:'', bounds:{}, desired:{}};
    var refresh = true;
    try {
      refresh = truth(r_pref_bool('liveRefresh'));
      var hideClosed = truth(r_pref_bool('hideClosed'));
      var hideOpen = truth(r_pref_bool('hideOpen'));
      var target = Number(r_pref_num('folderSize'));
      var factor = Number.isFinite(target) && target > 0 ? Math.max(60, Math.min(140, Math.round(target / 5)*5)) / 100 : 1;
      var c = cls('SBIconController'), ic = get(c, 'sharedInstance');
      if (!ic) { once('controller', 'SpringBoard icon controller not found; no changes made'); return; }
      once('prefs', 'Options: closed=' + hideClosed + ', open=' + hideOpen +
        ', folder size=' + Math.round(factor * 100) + '%, live refresh=' + refresh);
      var mgr = get(ic, 'iconManager');
      var rc = first(mgr, ['rootFolderController','_rootFolderController']) ||
               first(ic, ['rootFolderController','_rootFolderController']);
      prepareEditGuard(ic, mgr, rc);
      if (!canMutate()) return;
      var home = homePages(ic, mgr, rc);
      if (!canMutate()) return;
      var openView = activeFolder(ic, mgr, rc, home.roots);
      if (openView && canMutate()) {
        once('open-found', 'Open folder view found');
        opened(openView, hideOpen);
      }
      var found = new Set();
      for (var pageIndex=0;pageIndex<home.pages.length;pageIndex++) {
        if (!canMutate()) return;
        findFolders(home.pages[pageIndex]).forEach(function (folder) { found.add(folder); });
      }
      if (!canMutate()) return;
      var folders = Array.from(found);
      once('folders:' + folders.length, 'Found ' + folders.length +
        ' folder preview(s) across ' + home.pages.length + ' Home Screen page(s)');
      if (!home.pages.length) return;
      for (var folderIndex=0;folderIndex<folders.length;folderIndex++) {
        if (!canMutate()) return;
        var folder = folders[folderIndex];
        // If a folder is opening, do not rescale borrowed transition content.
        closed(folder, hideClosed);
        if (!canMutate()) return;
        scale(folder, factor, ctx, !!openView);
      }
    } catch (e) {
      once('error', 'Stopped the current scan safely: ' + String(e));
      warning = true;
    } finally {
      for (var i=ctx.tmp.length-1;i>=0;i--) { try { release(ctx.tmp[i]); } catch (_) {} }
      running = false;
      // A one-shot scheduled after the previous scan avoids overlapping
      // RemoteCall requests. Shorter intervals can overload SpringBoard.
      // Leave SpringBoard plenty of time for gestures. When editing, only
      // the small read-only guard runs on future ticks, never a view scan.
      if (refresh) setTimeout(tick, warning || editStatus === 'unknown' ? 6000 : 3500);
      else once('one-time', 'One-time mode: no background timers; reapply to refresh');
      warning = false;
    }
  }
  log(TAG + '0.1.2 started. Respring restores system appearance.');
  tick();
})();
