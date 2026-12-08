-- Patch 39: give the first store products their real photos.
-- They were listed with random picsum.photos placeholder pictures; the new
-- photos live on the website/app at img/products/live/.
update products set photo_url = 'img/products/live/snack-box.jpg'        where photo_url = 'https://picsum.photos/seed/eqstore1/400';
update products set photo_url = 'img/products/live/cold-drinks.jpg'      where photo_url = 'https://picsum.photos/seed/eqstore2/400';
update products set photo_url = 'img/products/live/braai-pack.jpg'       where photo_url = 'https://picsum.photos/seed/eqstore3/400';
update products set photo_url = 'img/products/live/cupcakes.jpg'         where photo_url = 'https://picsum.photos/seed/eqstore4/400';
update products set photo_url = 'img/products/live/bunny-chow.jpg'       where photo_url = 'https://picsum.photos/seed/eqstore5/400';
update products set photo_url = 'img/products/live/milk-tart.jpg'        where photo_url = 'https://picsum.photos/seed/eqstore6/400';
update products set photo_url = 'img/products/live/usb-charger.jpg'      where photo_url = 'https://picsum.photos/seed/eqstore7/400';
update products set photo_url = 'img/products/live/earbuds.jpg'          where photo_url = 'https://picsum.photos/seed/eqstore8/400';
update products set photo_url = 'img/products/live/screen-protector.jpg' where photo_url = 'https://picsum.photos/seed/eqstore9/400';
