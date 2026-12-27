FROM busybox:1.37.0-musl
COPY index.html /www/index.html
COPY changelog.html /www/changelog.html
COPY og-image.png /www/og-image.png
COPY favicon.png /www/favicon.png
COPY app-icon.png /www/app-icon.png
COPY shots/ /www/shots/
COPY httpd.conf /etc/httpd.conf
EXPOSE 80
CMD ["httpd", "-f", "-v", "-p", "80", "-h", "/www", "-c", "/etc/httpd.conf"]
