/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "6a6a58a816f38a155b9e52bfc89cd41e"
  }, {
    "url": "pwa-512x512.png",
    "revision": "3b6bf1de70697ebc1da8e040bdbc590d"
  }, {
    "url": "pwa-192x192.png",
    "revision": "bf74334d7998b39ce21eede10f04d0c8"
  }, {
    "url": "index.html",
    "revision": "045bcb437a05268ee809b565b13d1f97"
  }, {
    "url": "icon.svg",
    "revision": "2af8bfe2911ce99926e2b76659765224"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "63ea6351b2818f843ed536ec980eeeee"
  }, {
    "url": "src/assets/images/product_white_sneakers_1797169636683.jpg",
    "revision": "16f57f66492be83d9a6e1cbec84f884f"
  }, {
    "url": "src/assets/images/product_model_shirt_1797169636382.jpg",
    "revision": "2f81e51f78b14aa0ca22706daa01ffee"
  }, {
    "url": "src/assets/images/product_blue_tshirt_1797169636664.jpg",
    "revision": "eb8ac211d1c0476abf642813a00316c4"
  }, {
    "url": "src/assets/images/product_blue_jeans_1797169637707.jpg",
    "revision": "6e6a0b39593e2a1f9dda26c4e03eff2e"
  }, {
    "url": "src/assets/images/product_black_shirt_1797169636483.jpg",
    "revision": "8999f9d584140d93c56c290e1b04d3c1"
  }, {
    "url": "src/assets/images/nimo_promo_hero_1797169636805.jpg",
    "revision": "6964fc1f2c246d80ec453b8b510fecdf"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-CEZMkoCJ.js",
    "revision": null
  }, {
    "url": "assets/web-BuCgVLlf.js",
    "revision": null
  }, {
    "url": "assets/web-BPg1i6h8.js",
    "revision": null
  }, {
    "url": "assets/web-0rxKDnZC.js",
    "revision": null
  }, {
    "url": "assets/index-CUl1HsSJ.css",
    "revision": null
  }, {
    "url": "assets/index-CBdfAeTF.js",
    "revision": null
  }, {
    "url": "assets/aistudio/file_000000002d0081faae26998cbac2ff50_c8e6e4f1.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "63ea6351b2818f843ed536ec980eeeee"
  }, {
    "url": "icon.svg",
    "revision": "2af8bfe2911ce99926e2b76659765224"
  }, {
    "url": "pwa-192x192.png",
    "revision": "bf74334d7998b39ce21eede10f04d0c8"
  }, {
    "url": "pwa-512x512.png",
    "revision": "3b6bf1de70697ebc1da8e040bdbc590d"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "6a6a58a816f38a155b9e52bfc89cd41e"
  }, {
    "url": "manifest.webmanifest",
    "revision": "3cae77ad6c6ab4e1aa6593cafc0ab9eb"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
