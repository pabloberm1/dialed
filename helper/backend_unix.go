//go:build !windows

package main

import (
	"github.com/pabloberm1/dialed/helper/internal/usbmtp"
	"github.com/pabloberm1/dialed/helper/internal/watch"
)

func platformBackend() watch.Backend { return usbmtp.New() }
